package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.*;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockServletContext;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.oauth2.jwt.BadJwtException;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.support.AnnotationConfigWebApplicationContext;
import org.springframework.web.servlet.config.annotation.EnableWebMvc;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * Runs the REAL OperationsSecurity filter chain (not a standalone controller) with the REAL NotificationDeliveryApi
 * in a Spring web application context. No database: admission and the delivery service are mocked and only used to
 * prove which requests reach them. Proves the narrow permitAll rule for the HMAC-authenticated M37 callback and
 * that every staff route stays behind the JWT filter.
 */
final class NotificationSecurityChainTest {
 static final byte[] KEY="0123456789abcdef0123456789abcdef".getBytes(StandardCharsets.UTF_8);
 static final UUID CELL=UUID.fromString("11111111-1111-4111-8111-111111111111"),FAC=UUID.fromString("22222222-2222-4222-8222-222222222222");
 static WorkforceAdmission admission;static NotificationDeliveryService service;

 @Configuration @EnableWebMvc @EnableWebSecurity
 static class Cfg {
  @Bean SecurityFilterChain chain(HttpSecurity http)throws Exception{return new OperationsSecurity().operationsChain(http);}
  // TEST DOUBLE for the issuer-verified decoder (the real one needs a live OIDC issuer): only the literal token "good" is accepted
  @Bean JwtDecoder decoder(){
   return token->{
    if(!"good".equals(token))throw new BadJwtException("bad token");
    return Jwt.withTokenValue(token).header("alg","none").subject(UUID.randomUUID().toString()).claim("scope","x").build();
   };
  }
  @Bean WorkforceAdmission admission(){return admission;}
  @Bean NotificationDeliveryService service(){return service;}
  @Bean ProviderSignatures signatures(){return new ProviderSignatures(Optional.of(new ProviderSignature(Map.of("k1",KEY),Duration.ofMinutes(5))));}
  @Bean NotificationDeliveryApi api(WorkforceAdmission a,NotificationDeliveryService s,ProviderSignatures p){return new NotificationDeliveryApi(a,s,p);}
 }

 AnnotationConfigWebApplicationContext ctx;MockMvc mvc;
 @BeforeEach void up(){
  admission=mock(WorkforceAdmission.class);service=mock(NotificationDeliveryService.class);
  ctx=new AnnotationConfigWebApplicationContext();ctx.setServletContext(new MockServletContext());ctx.register(Cfg.class);ctx.refresh();
  mvc=MockMvcBuilders.webAppContextSetup(ctx).addFilters(ctx.getBean("springSecurityFilterChain",jakarta.servlet.Filter.class)).build();
 }
 @AfterEach void down(){ctx.close();}

 private static String url(){return "/api/v1/operations/provider-callbacks/M37/testdouble/"+CELL+"/"+FAC;}
 private static byte[] body(){return "{\"eventId\":\"e1\",\"providerRef\":\"p1\",\"type\":\"DELIVERED\"}".getBytes(StandardCharsets.UTF_8);}
 private static org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder signed(byte[] b,long ts,String sig){
  return post(url()).contentType(MediaType.APPLICATION_JSON).content(b).header("X-Medicuria-Key-Id","k1")
   .header("X-Medicuria-Timestamp",Long.toString(ts)).header("X-Medicuria-Signature",sig);
 }

 @Test void callbackIsReachableWithoutJwtButOnlyAValidHmacIsApplied()throws Exception{
  when(service.applyReceipt(eq(CELL),eq(FAC),eq("testdouble"),eq("k1"),any())).thenReturn(NotificationDeliveryService.ReceiptStatus.APPLIED);
  long ts=java.time.Instant.now().getEpochSecond();
  mvc.perform(signed(body(),ts,ProviderSignature.sign(KEY,"testdouble",CELL,FAC,ts,body())))
   .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("APPLIED"));
  verify(service,times(1)).applyReceipt(eq(CELL),eq(FAC),eq("testdouble"),eq("k1"),any());
  verifyNoInteractions(admission);   // the callback never touches the JWT workforce path
  // the permitAll rule is NOT an HMAC bypass: forged, replayed-to-another-tenant and unsigned requests are rejected by the controller (JSON body proves it was reached)
  mvc.perform(signed(body(),ts,"0".repeat(64))).andExpect(status().isUnauthorized()).andExpect(jsonPath("$.error").value("rejected"));
  String other=ProviderSignature.sign(KEY,"testdouble",UUID.randomUUID(),FAC,ts,body());
  mvc.perform(signed(body(),ts,other)).andExpect(status().isUnauthorized()).andExpect(jsonPath("$.error").value("rejected"));
  mvc.perform(post(url()).contentType(MediaType.APPLICATION_JSON).content(body())).andExpect(status().isUnauthorized()).andExpect(jsonPath("$.error").value("rejected"));
  long stale=ts-3600;
  mvc.perform(signed(body(),stale,ProviderSignature.sign(KEY,"testdouble",CELL,FAC,stale,body()))).andExpect(status().isUnauthorized());
  verify(service,times(1)).applyReceipt(any(),any(),any(),any(),any());   // still exactly the one valid call
  // conflicting receipt maps to 409, not to an auth error
  when(service.applyReceipt(any(),any(),any(),any(),any())).thenThrow(new WorkflowViolation("receipt_conflict"));
  mvc.perform(signed(body(),ts,ProviderSignature.sign(KEY,"testdouble",CELL,FAC,ts,body()))).andExpect(status().isConflict());
 }

 @Test void permitAllIsNarrowEveryStaffRouteStillRequiresAJwt()throws Exception{
  String base="/api/v1/operations/connectors/M37/";
  UUID id=UUID.randomUUID();
  // unauthenticated: Spring Security answers 401 with a Bearer challenge and NO JSON body (it never reaches the controller)
  for(String path:new String[]{"queue","settings","dispatch",id+"/attempts",id+"/receipts",id+"/acknowledge",id+"/redrive",id+"/schedule","templates","preferences"}){
   for(var req:List.of(get(base+path),post(base+path).contentType(MediaType.APPLICATION_JSON).content("{}"),put(base+path).contentType(MediaType.APPLICATION_JSON).content("{}"))){
    mvc.perform(req).andExpect(status().isUnauthorized()).andExpect(header().exists("WWW-Authenticate")).andExpect(content().string(""));
   }
  }
  verifyNoInteractions(admission);verifyNoInteractions(service);
  // lookalike callback paths are not covered by the permit rule
  for(String p:new String[]{"/api/v1/operations/provider-callbacks/M37/testdouble/"+CELL,
    url()+"/extra","/api/v1/operations/provider-callbacks/M38/testdouble/"+CELL+"/"+FAC,"/api/v1/operations/provider-callbacks/M37/testdouble/"+CELL+"/"+FAC+"/"}){
   var r=mvc.perform(post(p).contentType(MediaType.APPLICATION_JSON).content("{}")).andReturn().getResponse();
   assertEquals(401,r.getStatus(),p);assertEquals("",r.getContentAsString(),p);
  }
  // a verified JWT reaches the controller, and the workforce admission is invoked (here it refuses -> not a 2xx)
  when(admission.requireAuthoritativeGrant(any())).thenThrow(new WorkflowViolation("workforce_grant_not_current"));
  // (no ControllerAdvice in this slim context, so the refusal surfaces as the servlet exception: proof the controller and admission were reached)
  var ex=assertThrows(jakarta.servlet.ServletException.class,()->mvc.perform(get(base+"queue").header("Authorization","Bearer good")));
  assertEquals("workforce_grant_not_current",ex.getCause().getMessage());
  verify(admission,times(1)).requireAuthoritativeGrant(any());
  verifyNoInteractions(service);
  // an invalid bearer token is rejected by the filter chain before admission
  mvc.perform(get(base+"queue").header("Authorization","Bearer forged")).andExpect(status().isUnauthorized());
  verify(admission,times(1)).requireAuthoritativeGrant(any());
 }

 @Test void callbackRouteAcceptsOnlyPost()throws Exception{
  mvc.perform(get(url())).andExpect(status().isMethodNotAllowed());
  mvc.perform(put(url()).contentType(MediaType.APPLICATION_JSON).content("{}")).andExpect(status().isMethodNotAllowed());
  verifyNoInteractions(service);
 }
}
