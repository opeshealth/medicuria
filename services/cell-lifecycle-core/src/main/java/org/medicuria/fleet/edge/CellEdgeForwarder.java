package org.medicuria.fleet.edge;

import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLParameters;
import org.springframework.security.oauth2.jwt.Jwt;
import org.medicuria.fleet.domain.Domain;
import org.medicuria.fleet.domain.GatewayRouteAdmission;

/**
 * Actual M39 data-plane ingress. A validated P03 JWT is supplied by the Spring
 * resource-server filter; the target is selected exclusively by M39's signed
 * route decision, independent live directory and deployment-trusted registry.
 *
 * The backend MUST independently validate clinical RBAC/consent and the JWT,
 * while upstream TLS MUST authenticate the backend workload.
 *
 * Placement epoch is verified just before HTTP dispatch, but true atomic
 * switch/drain fencing still requires cell-side stream admission and should
 * not be claimed from this synchronous check alone.
 */
public final class CellEdgeForwarder {
 public static final int MAX_REQUEST_BYTES=1024*1024;
 public static final int MAX_RESPONSE_BYTES=2*1024*1024;
 public record EdgeRequest(String routeKey,String method,String path,String query,
  Map<String,String> headers,byte[] body,Jwt verifiedJwt) {
  public EdgeRequest {
   body=body==null?new byte[0]:body.clone();
   headers=Map.copyOf(Objects.requireNonNull(headers));
  }
  @Override public byte[] body(){return body.clone();}
 }
 public record EdgeResponse(int status,String contentType,byte[] body) {
  public EdgeResponse {body=body.clone();}
  @Override public byte[] body(){return body.clone();}
 }
 /** Coded rejection; never include patient data, token, URL or exception cause. */
 public static final class Denied extends RuntimeException {
  public Denied(String code){super(code,null,false,false);}
 }
 @FunctionalInterface public interface Upstream {
  EdgeResponse send(URI destination,String method,Map<String,String> headers,byte[] body) throws Exception;
 }
 public static final class MutualTlsUpstream implements Upstream {
  private final HttpClient client;
  public MutualTlsUpstream(SSLContext context) {
   Objects.requireNonNull(context,"upstream_mutual_tls_required");
   SSLParameters params=new SSLParameters();
   params.setEndpointIdentificationAlgorithm("HTTPS");
   client=HttpClient.newBuilder().sslContext(context).sslParameters(params)
    .connectTimeout(Duration.ofSeconds(2)).followRedirects(HttpClient.Redirect.NEVER)
    .version(HttpClient.Version.HTTP_2).build();
  }
  /** Sends the request to the installation. A redirect, an answer from another address, one that is too large or of an unexpected type is refused. */
  @Override public EdgeResponse send(URI uri,String method,Map<String,String> headers,byte[] body)
    throws Exception{
   HttpRequest.Builder request=HttpRequest.newBuilder(uri).timeout(Duration.ofSeconds(8));
   for(var entry:headers.entrySet())request.header(entry.getKey(),entry.getValue());
   request.method(method,body.length==0?HttpRequest.BodyPublishers.noBody():
    HttpRequest.BodyPublishers.ofByteArray(body));
   HttpResponse<InputStream> result=client.send(request.build(),HttpResponse.BodyHandlers.ofInputStream());
   try(InputStream content=result.body()){
    int code=result.statusCode();
    if(code<200 || code>=300 && code<400 || code>=600 ||
       !uri.equals(result.uri()))
     throw new Denied("upstream_protocol_denied");
    long advertised=result.headers().firstValueAsLong("Content-Length").orElse(-1);
    if(advertised>MAX_RESPONSE_BYTES)throw new Denied("upstream_response_too_large");
    byte[] received=content.readNBytes(MAX_RESPONSE_BYTES+1);
    if(received.length>MAX_RESPONSE_BYTES)throw new Denied("upstream_response_too_large");
    String type=result.headers().firstValue("Content-Type").orElse("application/json");
    if(!allowedContentType(type))throw new Denied("upstream_content_type_denied");
    return new EdgeResponse(code,type,received);
   }
  }
 }

 private final GatewayRouteAdmission admission;
 private final GatewayRouteAdmission.Directory directory;
 private final Upstream upstream;
 private final Clock clock;
 private final CellEpochProof.Issuer proofIssuer;

 /** Explicit legacy-test constructor; production EdgeGatewayApp always passes a proof issuer. */
 public CellEdgeForwarder(GatewayRouteAdmission admission,
   GatewayRouteAdmission.Directory directory,Upstream upstream,Clock clock) {
  this(admission,directory,upstream,clock,null);
 }
 public CellEdgeForwarder(GatewayRouteAdmission admission,
   GatewayRouteAdmission.Directory directory,Upstream upstream,Clock clock,
   CellEpochProof.Issuer proofIssuer) {
  this.admission=Objects.requireNonNull(admission);
  this.directory=Objects.requireNonNull(directory);
  this.upstream=Objects.requireNonNull(upstream);
  this.clock=Objects.requireNonNull(clock);
  this.proofIssuer=proofIssuer;
 }
 static boolean allowedContentType(String raw){
  if(raw==null || raw.length()>120)return false;
  String type=raw.toLowerCase(Locale.ROOT);
  return type.matches("application/(json|fhir\\+json|merge-patch\\+json)(;\\s*charset=utf-8)?");
 }
 static boolean validPath(String path) {
  return path!=null && path.length()<=2048 && path.matches("/api/v1/[A-Za-z0-9/_\\-\\.]{1,2039}") &&
   !path.contains("..") && !path.contains("//") && !path.endsWith("/") && !path.contains("\\");
 }
 static boolean validQuery(String query){
  return query==null || query.length()<=4096 &&
   query.matches("[A-Za-z0-9_~!$&'()*+,;=:@%./-]*") &&
   !query.contains("%0d") && !query.contains("%0a") &&
   !query.contains("%0D") && !query.contains("%0A");
 }
 static UUID userUuid(String v){
  try{return UUID.fromString(v);}catch(RuntimeException e){throw new Denied("clinical_cell_scope_denied");}
 }

 /**
  * Checks the staff token against this hospital, takes the current routing decision, checks the fence once more just before sending, and passes on only
  * the headers that are needed. Any doubt ends in a refusal; it never retries or tries another address.
  */
 public EdgeResponse forward(EdgeRequest request){
  try{
   if(request==null || request.verifiedJwt()==null)
    throw new Denied("verified_identity_required");
   if(!Set.of("GET","POST","PUT","PATCH","DELETE").contains(request.method()) ||
      !validPath(request.path()) || !validQuery(request.query()))
    throw new Denied("invalid_edge_request");
   if(request.body().length>MAX_REQUEST_BYTES || request.method().equals("GET") && request.body().length!=0)
    throw new Denied("invalid_edge_request");
   Jwt jwt=request.verifiedJwt();
   Instant now=clock.instant();
   if(jwt.getExpiresAt()==null || !jwt.getExpiresAt().isAfter(now) ||
      jwt.getIssuedAt()==null || jwt.getIssuedAt().isAfter(now.plusSeconds(5)) ||
      jwt.getTokenValue()==null || jwt.getTokenValue().isBlank())
    throw new Denied("verified_identity_required");
   UUID authCell=userUuid(jwt.getClaimAsString("medicuria_cell"));
   UUID facility=userUuid(jwt.getClaimAsString("medicuria_facility"));
   // A token valid for another route in the same physical cell is not an
   // authorization to visit this hospital. P03 must issue the route binding.
   if(!request.routeKey().equals(jwt.getClaimAsString("medicuria_route_key")))
    throw new Denied("clinical_cell_scope_denied");
   if(facility.equals(new UUID(0,0)) || authCell.equals(new UUID(0,0)))
    throw new Denied("clinical_cell_scope_denied");
   List<String> grants=jwt.getClaimAsStringList("medicuria_permissions");
   Number permissionExpiry=jwt.getClaim("medicuria_grant_expires");
   if(grants==null || grants.isEmpty() || grants.size()>512 ||
      grants.stream().anyMatch(v->v==null || !v.matches("[a-z][a-z0-9:_-]{2,90}")) ||
      permissionExpiry==null || permissionExpiry.longValue()<=now.getEpochSecond() ||
      permissionExpiry.longValue()>now.plusSeconds(900).getEpochSecond())
    throw new Denied("clinical_workforce_grant_denied");
   GatewayRouteAdmission.Target target=admission.admit(request.routeKey());
   if(!authCell.equals(target.cellId()))throw new Denied("clinical_cell_scope_denied");

   // Fresh independent control-plane fence immediately before forwarding.
   GatewayRouteAdmission.CurrentRoute fence=directory.snapshot(request.routeKey());
   if(fence==null || !request.routeKey().equals(fence.routeKey()) ||
      !target.cellId().equals(fence.cellId()) ||
      target.placementEpoch()!=fence.placementEpoch() ||
      target.directoryVersion()!=fence.directoryVersion() ||
      !Domain.routable(fence.cellState(),fence.health(),fence.observedAt(),clock.instant()))
    throw new Denied("routing_fence_changed");

   URI to=URI.create(target.destination().toString().replaceAll("/$","")+
     request.path()+(request.query()==null || request.query().isEmpty()?"":"?"+request.query()));
   if(!target.destination().getHost().equals(to.getHost()) ||
      !target.destination().getScheme().equals(to.getScheme()) ||
      target.destination().getPort()!=to.getPort())
    throw new Denied("untrusted_edge_upstream");

   java.util.Map<String,String> forwardHeaders=new java.util.LinkedHashMap<>();
   forwardHeaders.put("Authorization","Bearer "+jwt.getTokenValue());
   String accept=request.headers().getOrDefault("accept","application/json");
   if(accept.isBlank() || accept.length()>256 || accept.indexOf('\n')>=0 ||
      accept.indexOf('\r')>=0)
    throw new Denied("invalid_edge_header");
   forwardHeaders.put("Accept",accept);
   forwardHeaders.put("X-Medicuria-Cell-Id",target.cellId().toString());
   forwardHeaders.put("X-Medicuria-Route-Epoch",Long.toString(target.placementEpoch()));
   forwardHeaders.put("X-Medicuria-Directory-Version",Long.toString(target.directoryVersion()));
   if(proofIssuer!=null) {
    // The signed proof binds the independently verified staff token, exact
    // hospital/facility/cell, epoch, request path and request body. The cell
    // refuses replay or stale epoch under a transaction-long fence lease.
    forwardHeaders.put("X-Medicuria-Cell-Proof",
      proofIssuer.issue(new CellEpochProof.Binding(request.routeKey(),
        target.cellId(),facility,target.placementEpoch(),target.directoryVersion()),
        request.method(),request.path(),request.query(),jwt.getTokenValue(),request.body()));
   }
   for(String key:List.of("content-type","if-match","idempotency-key")){
    String val=request.headers().get(key);
    if(val!=null){
     if(val.isBlank() || val.length()>256 || val.indexOf('\n')>=0 || val.indexOf('\r')>=0)
      throw new Denied("invalid_edge_header");
     if("content-type".equals(key) && !allowedContentType(val))
      throw new Denied("invalid_edge_header");
     forwardHeaders.put(key,val);
    }
   }
   if(request.body().length>0 && !forwardHeaders.containsKey("content-type"))
    throw new Denied("edge_content_type_required");

   EdgeResponse response=upstream.send(to,request.method(),Map.copyOf(forwardHeaders),request.body());
   if(response==null || response.status()<200 || response.status()>=300 && response.status()<400 ||
      response.status()>=600 || response.body().length>MAX_RESPONSE_BYTES ||
      !allowedContentType(response.contentType()))
    throw new Denied("untrusted_edge_response");
   return response;
  } catch(Denied e){throw e;
  } catch(Exception ex){
   // No stale-route fallback, redirect, retry, raw URL or sensitive diagnostic.
   throw new Denied("edge_admission_or_upstream_unavailable");
  }
 }
}
