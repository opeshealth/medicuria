package org.medicuria.http;
import com.sun.net.httpserver.HttpExchange;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
/**
 * Every JSON answer of the clinical service goes out here. It sets the headers against storing and misreading the answer and gives the answer its
 * request id. Patient details never go to the log.
 */
public final class ClinicalResponse {
 private ClinicalResponse() {}
 public static void send(HttpExchange x,int status,String json) throws IOException {send(x,status,json,UUID.randomUUID());}
 public static void send(HttpExchange x,int status,String json,UUID requestId) throws IOException {
  if(requestId==null)throw new IllegalArgumentException("Correlation ID must be server-generated");
  var headers=x.getResponseHeaders();
  headers.set("Content-Type","application/json; charset=utf-8");
  headers.set("Cache-Control","no-store, private");
  headers.set("Pragma","no-cache");
  headers.set("X-Content-Type-Options","nosniff");
  headers.set("Referrer-Policy","no-referrer");
  headers.set("Content-Security-Policy","default-src 'none'; frame-ancestors 'none'");
  headers.set("Cross-Origin-Resource-Policy","same-origin");
  // P01-B0018: server-generated opaque trace token, never a user-supplied value.
  headers.set("X-Request-ID",requestId.toString());
  byte[] b=json.getBytes(StandardCharsets.UTF_8);
  x.sendResponseHeaders(status,b.length);
  try(var out=x.getResponseBody()){out.write(b);}
 }
 /** The same answer for an endpoint served by Spring MVC: identical status, headers (names, values, order) and body. */
 public static void send(ClinicalExchange x,int status,String json) throws IOException {send(x,status,json,UUID.randomUUID());}
 public static void send(ClinicalExchange x,int status,String json,UUID requestId) throws IOException {
  if(requestId==null)throw new IllegalArgumentException("Correlation ID must be server-generated");
  var headers=new java.util.LinkedHashMap<String,String>();
  headers.put("Content-Type","application/json; charset=utf-8");
  headers.put("Cache-Control","no-store, private");
  headers.put("Pragma","no-cache");
  headers.put("X-Content-Type-Options","nosniff");
  headers.put("Referrer-Policy","no-referrer");
  headers.put("Content-Security-Policy","default-src 'none'; frame-ancestors 'none'");
  headers.put("Cross-Origin-Resource-Policy","same-origin");
  headers.put("X-Request-ID",requestId.toString());
  x.respond(status,headers,json.getBytes(StandardCharsets.UTF_8));
 }
 public static String problem(int status,String code) {return "{\"status\":"+status+",\"code\":\""+code+"\"}";}
}
