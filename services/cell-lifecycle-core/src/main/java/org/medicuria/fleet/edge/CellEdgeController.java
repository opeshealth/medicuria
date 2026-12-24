package org.medicuria.fleet.edge;

import java.io.IOException;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.bind.annotation.RestControllerAdvice;

/** Direct HTTPS edge endpoint. The management-plane APIs are not scanned in edge mode. */
@RestController
public final class CellEdgeController {
 private final CellEdgeForwarder forwarding;
 public CellEdgeController(CellEdgeForwarder forwarding){this.forwarding=forwarding;}

 /** Takes a staff request for one hospital, checks its size and hands it to the forwarder. */
 @RequestMapping("/edge/{routeKey}/**")
 public ResponseEntity<byte[]> clinical(
  @PathVariable String routeKey,
  @RequestHeader Map<String,String> requestHeaders,
  HttpServletRequest request,
  @AuthenticationPrincipal Jwt verifiedJwt
 ) {
  String prefix="/edge/"+routeKey;
  String uri=request.getRequestURI();
  if(!uri.startsWith(prefix+"/"))
   throw new CellEdgeForwarder.Denied("invalid_edge_request");
  String path=uri.substring(prefix.length());
  if(request.getContentLengthLong()>CellEdgeForwarder.MAX_REQUEST_BYTES)
   throw new CellEdgeForwarder.Denied("invalid_edge_request");
  byte[] body;
  try {
   body=request.getInputStream().readNBytes(CellEdgeForwarder.MAX_REQUEST_BYTES+1);
  }catch(IOException e){
   throw new CellEdgeForwarder.Denied("edge_payload_unavailable");
  }
  if(body.length>CellEdgeForwarder.MAX_REQUEST_BYTES)
   throw new CellEdgeForwarder.Denied("invalid_edge_request");
  Map<String,String> headers=new HashMap<>();
  requestHeaders.forEach((k,v)->headers.put(k.toLowerCase(Locale.ROOT),v));
  CellEdgeForwarder.EdgeResponse result=forwarding.forward(
   new CellEdgeForwarder.EdgeRequest(routeKey,request.getMethod(),path,
    request.getQueryString(),headers,body,verifiedJwt));
  return ResponseEntity.status(result.status())
   .header(HttpHeaders.CACHE_CONTROL,"no-store")
   .contentType(MediaType.parseMediaType(result.contentType()))
   .body(result.body());
 }

 @RestControllerAdvice
 public static class Errors {
  /** Turns a refusal code into its HTTP status. Codes not listed answer 503. */
  @ExceptionHandler(CellEdgeForwarder.Denied.class)
  public ResponseEntity<Map<String,String>> denied(CellEdgeForwarder.Denied e){
   String code=e.getMessage();
   int status=switch(code) {
    case "verified_identity_required" -> 401;
    case "clinical_cell_scope_denied","clinical_workforce_grant_denied" -> 403;
    case "invalid_edge_request","invalid_edge_header","edge_content_type_required" -> 400;
    case "untrusted_edge_response","upstream_protocol_denied",
         "upstream_response_too_large","upstream_content_type_denied" -> 502;
    default -> 503;
   };
   return ResponseEntity.status(status).header(HttpHeaders.CACHE_CONTROL,"no-store")
    .contentType(MediaType.APPLICATION_JSON).body(Map.of("error",code));
  }
 }
}
