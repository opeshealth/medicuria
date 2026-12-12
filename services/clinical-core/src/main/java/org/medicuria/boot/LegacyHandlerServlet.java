package org.medicuria.boot;

import com.sun.net.httpserver.HttpHandler;
import jakarta.servlet.http.HttpServlet;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.net.URI;
import java.net.URISyntaxException;
import java.nio.charset.StandardCharsets;
import java.util.Objects;

/**
 * Hands every request to the one existing {@code HttpHandler} (the router), exactly as the JDK server's single "/" context does. Mapped to "/*", so nothing else
 * in the servlet container answers a clinical request. It decides nothing itself: path, method, header, length, sign-in and gate checks stay in the handlers,
 * in their existing order.
 *
 * <p>{@link #service} is overridden rather than doGet and the rest, so HEAD, OPTIONS, TRACE and unknown methods reach the handler instead of being answered
 * by {@link HttpServlet}.
 */
public final class LegacyHandlerServlet extends HttpServlet {
 private static final long serialVersionUID=1L;
 /**
  * The two things the adapter needs that the servlet API cannot do. The host puts one on every request under {@link #CONNECTION}
  * (see {@link ClinicalCoreApplication}).
  */
 public interface Connection {
  /** Sends this Content-Type value exactly as the handler wrote it. Through the servlet API the container rewrites it ("; charset" loses its space). */
  void contentType(String value);
  /**
   * Closes the connection and sends nothing more, not even an error page. The JDK server does this when a handler fails before answering or leaves
   * its answer incomplete.
   */
  void drop();
 }
 /** Request attribute holding the {@link Connection} of the request. */
 public static final String CONNECTION="org.medicuria.boot.connection";
 private static final System.Logger LOG=System.getLogger("org.medicuria.boot");
 private final transient HttpHandler handler;

 public LegacyHandlerServlet(HttpHandler handler){this.handler=Objects.requireNonNull(handler);}

 @Override protected void service(HttpServletRequest request,HttpServletResponse response)throws IOException{
  URI uri=requestTarget(request);
  if(uri==null){refuseTarget(response);return;}
  Connection connection=request.getAttribute(CONNECTION) instanceof Connection held?held:null;
  ServletHttpExchange exchange=new ServletHttpExchange(request,response,uri,connection);
  try{handler.handle(exchange);}
  // The handlers answer their own failures (503). What still escapes is a broken connection or a defect; neither message is logged, it could carry request data.
  catch(IOException e){LOG.log(System.Logger.Level.DEBUG,"clinical handler stopped on an input or output failure: {0}",e.getClass().getName());}
  catch(RuntimeException e){LOG.log(System.Logger.Level.WARNING,"clinical handler failed without answering: {0}",e.getClass().getName());}
  if(exchange.answered())return;
  if(connection!=null){connection.drop();return;}
  // Only without the host's connection (it always provides one): never let an unanswered request leave as an empty 200.
  if(!response.isCommitted()){response.reset();response.setStatus(500);response.setHeader("Connection","close");response.setContentLength(0);}
 }

 /**
  * The request target as the JDK server parses it: the raw path and raw query, unchanged. Null where the JDK server refuses the request before any handler
  * runs (a target that is not a URI, or one that starts with two slashes).
  */
 static URI requestTarget(HttpServletRequest request){
  String path=request.getRequestURI(),query=request.getQueryString();
  if(path==null)return null;
  String target=query==null?path:path+"?"+query;
  if(target.startsWith("//"))return null;
  try{return new URI(target);}catch(URISyntaxException e){return null;}
 }

 /** The JDK server's own refusal of such a target: same status, body and content type, and the connection is closed. */
 private static void refuseTarget(HttpServletResponse response)throws IOException{
  byte[] body="<h1>400 Bad Request</h1>Bad request URI".getBytes(StandardCharsets.ISO_8859_1);
  response.setStatus(400);response.setContentType("text/html");response.setContentLength(body.length);response.setHeader("Connection","close");
  response.getOutputStream().write(body);
 }
}
