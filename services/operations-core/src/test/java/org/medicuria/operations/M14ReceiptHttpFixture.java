package org.medicuria.operations;

import com.nimbusds.jose.*;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jwt.*;
import java.security.*;
import java.security.interfaces.*;
import java.time.Instant;
import java.util.*;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockServletContext;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.test.web.servlet.*;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.support.AnnotationConfigWebApplicationContext;
import org.springframework.web.servlet.config.annotation.EnableWebMvc;
import tools.jackson.databind.json.JsonMapper;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;

/**
 * Not a test: a helper that starts M14Api behind the real security chain with tokens it signs itself. Needs no
 * database.
 */
final class M14ReceiptHttpFixture implements AutoCloseable {
 private static final String ISSUER="https://synthetic-issuer.invalid";
 private final KeyPair keys;
 private final AnnotationConfigWebApplicationContext context=new AnnotationConfigWebApplicationContext();
 private final JsonMapper json=JsonMapper.builder().build();
 private final MockMvc mvc;

 @TestConfiguration(proxyBeanMethods=false) @EnableWebSecurity @EnableWebMvc
 static class Security {
  @Bean SecurityFilterChain chain(HttpSecurity http)throws Exception{return new OperationsSecurity().operationsChain(http);}
 }
 M14ReceiptHttpFixture(M14Api controller)throws Exception{
  var generator=KeyPairGenerator.getInstance("RSA");generator.initialize(2048);keys=generator.generateKeyPair();
  var decoder=NimbusJwtDecoder.withPublicKey((RSAPublicKey)keys.getPublic()).build();
  decoder.setJwtValidator(JwtValidators.createDefaultWithValidators(
   new JwtIssuerValidator(ISSUER),new JwtClaimValidator<List<String>>("aud",v->v!=null&&v.contains("medicuria-operations"))));
  context.setServletContext(new MockServletContext());
  context.addBeanFactoryPostProcessor(factory->{factory.registerSingleton("jwtDecoder",decoder);factory.registerSingleton("m14Api",controller);});
  context.register(Security.class);context.refresh();
  var gate=new Issue71ModuleGateFilter(Map.of("MEDICURIA_M14_ENABLED","true","MEDICURIA_M14_AUTHORIZATION_REF","SYNTHETIC-CI-NOT-AUTHORIZED")::get);
  mvc=MockMvcBuilders.webAppContextSetup(context).addFilters(gate,context.getBean("springSecurityFilterChain",jakarta.servlet.Filter.class)).build();
 }
 String token(UUID actor,UUID cell,UUID facility,String...permissions)throws Exception{
  var now=Instant.now();
  var claims=new JWTClaimsSet.Builder().issuer(ISSUER).audience("medicuria-operations").subject(actor.toString())
   .issueTime(Date.from(now)).expirationTime(Date.from(now.plusSeconds(300)))
   .claim("medicuria_cell",cell.toString()).claim("medicuria_facility",facility.toString())
   .claim("medicuria_permissions",List.of(permissions)).claim("medicuria_grant_revision",1)
   .claim("medicuria_grant_expires",now.plusSeconds(300).getEpochSecond()).build();
  var jwt=new SignedJWT(new JWSHeader(JWSAlgorithm.RS256),claims);
  jwt.sign(new RSASSASigner((RSAPrivateKey)keys.getPrivate()));return jwt.serialize();
 }
 MvcResult send(UUID id,String suffix,Map<String,Object> body,String token)throws Exception{
  var request=post("/api/v1/operations/M14/cases/"+id+"/handover"+suffix)
   .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(body));
  if(token!=null)request.header("Authorization","Bearer "+token);
  return mvc.perform(request).andReturn();
 }
 MvcResult read(String path,String token)throws Exception{
  return mvc.perform(get("/api/v1/operations/M14/"+path).header("Authorization","Bearer "+token)).andReturn();
 }
 @Override public void close(){context.close();}
}
