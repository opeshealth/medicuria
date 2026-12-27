package org.medicuria.fleet.edge;

import java.io.InputStream;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.security.KeyStore;
import java.time.Clock;
import java.util.Arrays;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import javax.net.ssl.KeyManagerFactory;
import javax.net.ssl.SSLContext;
import javax.net.ssl.TrustManagerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.jdbc.autoconfigure.DataSourceAutoConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.security.web.SecurityFilterChain;
import org.medicuria.fleet.domain.GatewayCellDestinationRegistry;
import org.medicuria.fleet.domain.GatewayControlPlaneHttpClient;
import org.medicuria.fleet.domain.GatewayRouteAdmission;
import tools.jackson.databind.json.JsonMapper;

/**
 * An executable DATA-PLANE process selected with MEDICURIA_FLEET_PROCESS_MODE=edge.
 * The edge application scans no management-plane controllers or database beans.
 * It fails closed without HTTPS, private workload identity and trusted cell registry.
 */
@SpringBootApplication(exclude={DataSourceAutoConfiguration.class})
public class EdgeGatewayApp {
 @Bean Clock edgeClock(){return Clock.systemUTC();}
 @Bean JsonMapper edgeMapper(){return JsonMapper.builder().build();}

 static byte[] protectedFile(String path,int maxBytes){
  try{
   Path p=Path.of(path);
   if(!p.isAbsolute() || Files.isSymbolicLink(p) ||
       !Files.isRegularFile(p,LinkOption.NOFOLLOW_LINKS) ||
       Files.size(p)<1 || Files.size(p)>maxBytes)
    throw new IllegalStateException("edge_secret_unavailable");
   return Files.readAllBytes(p);
  }catch(Exception e){throw new IllegalStateException("edge_secret_unavailable");}
 }
 static char[] passphrase(String path){
  byte[] b=protectedFile(path,1024);
  try{
   String pass=new String(b,java.nio.charset.StandardCharsets.UTF_8).stripTrailing();
   if(pass.isEmpty() || pass.length()>256)throw new IllegalStateException("edge_secret_unavailable");
   return pass.toCharArray();
  }finally{Arrays.fill(b,(byte)0);}
 }
 static KeyStore store(String path,char[] pass)throws Exception{
  KeyStore ks=KeyStore.getInstance("PKCS12");
  try(InputStream in=Files.newInputStream(Path.of(path),LinkOption.NOFOLLOW_LINKS)){
   ks.load(in,pass);
  }
  return ks;
 }
 /** Loads the gateway's certificate and those it trusts, for TLS 1.3 only. The passwords are wiped from memory after use. */
 @Bean SSLContext edgeTlsContext(
  @Value("${medicuria.edge.tls.client-p12}")String clientP12,
  @Value("${medicuria.edge.tls.client-pass-file}")String clientPassFile,
  @Value("${medicuria.edge.tls.trust-p12}")String trustP12,
  @Value("${medicuria.edge.tls.trust-pass-file}")String trustPassFile){
  try{
   protectedFile(clientP12,10*1024*1024);
   protectedFile(trustP12,10*1024*1024);
   char[] clientPass=passphrase(clientPassFile),trustPass=passphrase(trustPassFile);
   try{
    KeyStore client=store(clientP12,clientPass),trust=store(trustP12,trustPass);
    KeyManagerFactory km=KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm());
    TrustManagerFactory tm=TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
    km.init(client,clientPass);
    tm.init(trust);
    SSLContext ssl=SSLContext.getInstance("TLSv1.3");
    ssl.init(km.getKeyManagers(),tm.getTrustManagers(),null);
    return ssl;
   }finally{
    Arrays.fill(clientPass,'\0');Arrays.fill(trustPass,'\0');
   }
  }catch(Exception e){throw new IllegalStateException("edge_mtls_not_configured");}
 }

 /** The connection to the management service. The service token is read from its file at each call, so a new one is used at once. */
 @Bean GatewayControlPlaneHttpClient edgeManagementClient(
  @Value("${medicuria.edge.control-plane-url}")String origin,
  @Value("${medicuria.edge.control-plane-host}")String host,
  @Value("${medicuria.edge.workload-token-file}")String tokenFile,
  SSLContext edgeTlsContext,JsonMapper edgeMapper){
  GatewayControlPlaneHttpClient.WorkloadTokens workloadTokens=()->{
   byte[] b=protectedFile(tokenFile,8192);
   try{return new String(b,java.nio.charset.StandardCharsets.UTF_8).strip();}
   finally{Arrays.fill(b,(byte)0);}
  };
  return new GatewayControlPlaneHttpClient(URI.create(origin),host,
   new GatewayControlPlaneHttpClient.MutualTlsExchange(edgeTlsContext,workloadTokens),
   edgeMapper);
 }
 /** Reads the address of each installation from the settings; a wrong or repeated entry stops the start-up. */
 @Bean GatewayCellDestinationRegistry edgeDestinations(
  @Value("${medicuria.edge.trusted-dns-suffix}")String suffix,
  @Value("${medicuria.edge.cell-destinations}")String raw){
  Map<UUID,URI> targets=new HashMap<>();
  if(raw==null || raw.isBlank() || raw.length()>200_000)
   throw new IllegalStateException("edge_registry_not_configured");
  try{
   for(String pair:raw.split(",",-1)){
    String[] parts=pair.split("=",2);
    if(parts.length!=2)throw new IllegalArgumentException();
    UUID id=UUID.fromString(parts[0].trim());
    URI uri=URI.create(parts[1].trim());
    if(targets.putIfAbsent(id,uri)!=null)throw new IllegalArgumentException();
   }
   return new GatewayCellDestinationRegistry(targets,suffix);
  }catch(Exception e){throw new IllegalStateException("edge_registry_not_configured");}
 }
 @Bean GatewayRouteAdmission edgeAdmission(
  @Value("${medicuria.fleet.routing-key}")String key,
  @Value("${medicuria.edge.trusted-dns-suffix}")String suffix,
  Clock edgeClock,GatewayControlPlaneHttpClient edgeManagementClient,
  GatewayCellDestinationRegistry edgeDestinations){
  return new GatewayRouteAdmission(key,edgeClock,edgeManagementClient,
   edgeManagementClient,edgeDestinations,suffix);
 }
 @Bean CellEpochProof.Issuer edgeCellProofIssuer(
  @Value("${medicuria.edge.cell-proof-key-id}")String keyId,
  @Value("${medicuria.edge.cell-proof-key-file}")String keyFile,Clock edgeClock){
  // Independent from the M39 management-plane routing signature secret.
  byte[] secret=protectedFile(keyFile,128);
  try{
   return new CellEpochProof.Issuer(keyId,secret,edgeClock);
  }finally{Arrays.fill(secret,(byte)0);}
 }
 @Bean CellEdgeForwarder edgeForwarder(GatewayRouteAdmission edgeAdmission,
  GatewayControlPlaneHttpClient edgeManagementClient,SSLContext edgeTlsContext,
  Clock edgeClock,CellEpochProof.Issuer edgeCellProofIssuer){
  return new CellEdgeForwarder(edgeAdmission,edgeManagementClient,
   new CellEdgeForwarder.MutualTlsUpstream(edgeTlsContext),edgeClock,
   edgeCellProofIssuer);
 }

 @Configuration(proxyBeanMethods=false)
 @EnableWebSecurity
 static class EdgeSecurity {
  /** Every address needs a valid staff token, and the gateway does not start without https. */
  @Bean SecurityFilterChain edgeChain(HttpSecurity http,
   @Value("${server.ssl.enabled:false}")boolean httpsEnabled)throws Exception {
   if(!httpsEnabled)throw new IllegalStateException("edge_https_listener_required");
   http.csrf(AbstractHttpConfigurer::disable)
    .sessionManagement(s->s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
    .authorizeHttpRequests(a->a.anyRequest().authenticated())
    .oauth2ResourceServer(o->o.jwt(Customizer.withDefaults()))
    // Sign-in keys that could not be read say nothing about the person: 503, and the page asks again. Without this the fault ends as 401, "signed out".
    .addFilterBefore((q,r,next)->{
     try{next.doFilter(q,r);}
     catch(org.springframework.security.authentication.AuthenticationServiceException e){
      var a=(jakarta.servlet.http.HttpServletResponse)r;a.setStatus(503);a.setHeader("Cache-Control","no-store");a.setContentType("application/json");
      a.getWriter().write("{\"error\":\"identity_unavailable\"}");
     }
    },org.springframework.security.web.authentication.logout.LogoutFilter.class);
   return http.build();
  }
  /** Accepts tokens only from the configured https issuer and for this gateway's audience. */
  @Bean JwtDecoder edgeJwtDecoder(
   @Value("${medicuria.edge.issuer}")String issuer,
   @Value("${medicuria.edge.audience}")String audience){
   if(!issuer.startsWith("https://") || issuer.length()>512 ||
      audience.isBlank() || audience.length()>180)
    throw new IllegalStateException("edge_oidc_not_configured");
   JwtDecoder decoder=JwtDecoders.fromIssuerLocation(issuer);
   if(!(decoder instanceof NimbusJwtDecoder d))
    throw new IllegalStateException("edge_oidc_decoder_unavailable");
   OAuth2TokenValidator<Jwt> aud=jwt->jwt.getAudience()!=null && jwt.getAudience().contains(audience)
    ?OAuth2TokenValidatorResult.success():
     OAuth2TokenValidatorResult.failure(new OAuth2Error("invalid_token","invalid_audience",null));
   d.setJwtValidator(new DelegatingOAuth2TokenValidator<>(
    JwtValidators.createDefaultWithIssuer(issuer),aud));
   return d;
  }
 }
}
