package org.medicuria.boot;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * Dispatch by path prefix, as the JDK server does for its contexts (sun.net.httpserver.ContextList): a context matches when the decoded request path starts
 * with its path, and the longest matching context wins. A request that matches none gets the JDK server's own answer for "no context".
 *
 * <p>It lets a start-up class that registers several prefixes use one "/" handler, which is all a servlet container needs to host it.
 */
public final class PrefixRouter implements HttpHandler {
 private static final byte[] NO_CONTEXT="<h1>404 Not Found</h1>No context found for request".getBytes(StandardCharsets.ISO_8859_1);
 private final List<Map.Entry<String,HttpHandler>> contexts;

 /** @param contexts path prefix to handler; every prefix starts with "/", as the JDK server requires of a context path */
 public PrefixRouter(Map<String,HttpHandler> contexts){
  Objects.requireNonNull(contexts);
  List<Map.Entry<String,HttpHandler>> copy=new ArrayList<>();
  for(Map.Entry<String,HttpHandler> context:contexts.entrySet()){
   String path=context.getKey();
   if(path==null||path.isEmpty()||path.charAt(0)!='/')throw new IllegalArgumentException("Illegal value for path");
   copy.add(Map.entry(path,Objects.requireNonNull(context.getValue(),"handler for "+path)));
  }
  this.contexts=List.copyOf(copy);
 }

 @Override public void handle(HttpExchange exchange)throws IOException{
  String path=exchange.getRequestURI().getPath();
  // The JDK server fails on a target without a path and closes the connection; failing here has the same result on either runtime.
  if(path==null)throw new IllegalStateException("request target has no path");
  HttpHandler chosen=null;int longest=0;
  for(Map.Entry<String,HttpHandler> context:contexts){
   String prefix=context.getKey();
   if(path.startsWith(prefix)&&prefix.length()>longest){longest=prefix.length();chosen=context.getValue();}
  }
  if(chosen!=null){chosen.handle(exchange);return;}
  exchange.getResponseHeaders().set("Content-Type","text/html");
  exchange.getResponseHeaders().set("Connection","close");
  exchange.sendResponseHeaders(404,NO_CONTEXT.length);
  try(OutputStream out=exchange.getResponseBody()){out.write(NO_CONTEXT);}
 }
}
