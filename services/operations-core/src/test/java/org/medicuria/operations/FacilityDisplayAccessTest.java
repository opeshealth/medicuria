package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockServletContext;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.oauth2.jwt.BadJwtException;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.web.context.support.AnnotationConfigWebApplicationContext;
import org.springframework.web.servlet.config.annotation.EnableWebMvc;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * Runs the REAL OperationsSecurity filter chain with the REAL FacilityDisplayApi, FacilityProfileApi, FacilityMembership and
 * WorkforceAdmission. No database: the profile service is mocked and only proves which requests reach it and with which scope.
 * Proves that a signed-in member without any module permission reads the display values of the token's own facility, and that
 * the full profile, its history and its change stay behind the workforce grant. Synthetic values only.
 */
final class FacilityDisplayAccessTest {
 static final UUID CELL=UUID.fromString("11111111-1111-4111-8111-111111111111"),FAC=UUID.fromString("22222222-2222-4222-8222-222222222222"),
  OTHER=UUID.fromString("33333333-3333-4333-8333-333333333333"),STAFF=UUID.fromString("44444444-4444-4444-8444-444444444444");
 static final String DISPLAY="/api/v1/operations/M29/facility-profile/display",PROFILE="/api/v1/operations/M29/facility-profile";
 static FacilityProfileService service;

 /** TEST DOUBLE for the issuer-verified decoder (the real one needs a live OIDC issuer): the token text names one synthetic identity. */
 static Jwt identity(String token){
  long now=Instant.now().getEpochSecond();
  var jwt=Jwt.withTokenValue(token).header("alg","none").subject(STAFF.toString()).claim("medicuria_cell",CELL.toString())
   .claim("medicuria_grant_revision",1);
  return switch(token){
   // a nurse, receptionist or pharmacist: belongs to the facility, holds no operations permission
   case "member"->jwt.claim("medicuria_facility",FAC.toString()).claim("medicuria_permissions",List.of()).claim("medicuria_grant_expires",now+600).build();
   case "stores"->jwt.claim("medicuria_facility",FAC.toString()).claim("medicuria_permissions",List.of("m22:read")).claim("medicuria_grant_expires",now+600).build();
   case "expired"->jwt.claim("medicuria_facility",FAC.toString()).claim("medicuria_permissions",List.of()).claim("medicuria_grant_expires",now-1).build();
   case "toolong"->jwt.claim("medicuria_facility",FAC.toString()).claim("medicuria_permissions",List.of()).claim("medicuria_grant_expires",now+86400).build();
   case "nofacility"->jwt.claim("medicuria_permissions",List.of()).claim("medicuria_grant_expires",now+600).build();
   default->throw new BadJwtException("bad token");
  };
 }

 @Configuration @EnableWebMvc @EnableWebSecurity
 static class Cfg {
  @Bean SecurityFilterChain chain(HttpSecurity http)throws Exception{return new OperationsSecurity().operationsChain(http);}
  @Bean JwtDecoder decoder(){return FacilityDisplayAccessTest::identity;}
  // the REAL admission: a token without a module permission is refused before it asks the database anything
  @Bean WorkforceAdmission admission(){return new WorkforceAdmission(mock(JdbcTemplate.class),mock(PlatformTransactionManager.class));}
  @Bean FacilityProfileService service(){return service;}
  @Bean FacilityDisplayApi display(FacilityProfileService s){var settings=mock(FacilitySettings.class);when(settings.pausedFormHours(any())).thenReturn(8);when(settings.phoneCountryCode(any())).thenReturn("237");return new FacilityDisplayApi(s,settings,"Africa/Douala");}
  @Bean FacilityProfileApi profile(WorkforceAdmission a,FacilityProfileService s){return new FacilityProfileApi(a,s,mock(FacilityProfileChanges.class));}
 }

 AnnotationConfigWebApplicationContext ctx;MockMvc mvc;
 @BeforeEach void up(){
  service=mock(FacilityProfileService.class);
  ctx=new AnnotationConfigWebApplicationContext();ctx.setServletContext(new MockServletContext());ctx.register(Cfg.class);ctx.refresh();
  mvc=MockMvcBuilders.webAppContextSetup(ctx).addFilters(ctx.getBean("springSecurityFilterChain",jakarta.servlet.Filter.class)).build();
 }
 @AfterEach void down(){ctx.close();}

 private static FacilityProfileService.Profile saved(){
  var values=new FacilityProfileService.Values("Synthetic Hospital","XAF","fr","DD/MM/YYYY","24H","Synthetic Road 1","+000 111 222",null,null,null,"Synthetic-City",null,null);
  return new FacilityProfileService.Profile(true,7,values,UUID.randomUUID().toString(),"2026-01-01T00:00:00Z");
 }
 private String refusal(org.springframework.test.web.servlet.RequestBuilder request){
  // no ControllerAdvice in this slim context, so a refusal by the controller surfaces as the servlet exception
  var ex=assertThrows(jakarta.servlet.ServletException.class,()->mvc.perform(request));
  assertTrue(ex.getCause() instanceof WorkflowViolation,String.valueOf(ex.getCause()));
  return ex.getCause().getMessage();
 }

 @Test void aSignedOutCallerIsRefusedBeforeTheService()throws Exception{
  mvc.perform(get(DISPLAY)).andExpect(status().isUnauthorized()).andExpect(header().exists("WWW-Authenticate")).andExpect(content().string(""));
  mvc.perform(get(DISPLAY).header("Authorization","Bearer forged")).andExpect(status().isUnauthorized());
  // the display route is read only: no other method is served, signed in or not
  mvc.perform(put(DISPLAY).contentType(MediaType.APPLICATION_JSON).content("{}")).andExpect(status().isUnauthorized());
  verifyNoInteractions(service);
 }

 @Test void aMemberWithoutAnyPermissionReadsTheDisplayValuesOfTheTokenFacilityOnly()throws Exception{
  when(service.current(any())).thenReturn(saved());
  // facility and cell named by the caller in the query string or a header are ignored
  mvc.perform(get(DISPLAY).param("facility",OTHER.toString()).param("cell",OTHER.toString()).header("X-Medicuria-Facility",OTHER.toString())
    .header("Authorization","Bearer member"))
   .andExpect(status().isOk())
   .andExpect(jsonPath("$.configured").value(true)).andExpect(jsonPath("$.values.hospitalName").value("Synthetic Hospital"))
   // without the M02 connection the screens still get the installed hospital time zone (My reports waited for it for ever, 22 December)
   .andExpect(jsonPath("$.timeZone").value("Africa/Douala")).andExpect(jsonPath("$.pausedFormHours").value(8)).andExpect(jsonPath("$.phoneCountryCode").value("237"))
   .andExpect(jsonPath("$.values.city").value("Synthetic-City")).andExpect(jsonPath("$.values.defaultLanguage").value("fr"))
   // who changed the profile, when, and its version are not display values
   .andExpect(jsonPath("$.version").doesNotExist()).andExpect(jsonPath("$.changedBy").doesNotExist()).andExpect(jsonPath("$.changedAt").doesNotExist());
  var seen=ArgumentCaptor.forClass(OperationWorkflow.Actor.class);
  verify(service,times(1)).current(seen.capture());
  assertEquals(STAFF,seen.getValue().actor());assertEquals(CELL,seen.getValue().cell());assertEquals(FAC,seen.getValue().facility());
  assertTrue(seen.getValue().permissions().isEmpty());
  verify(service,never()).history(any(),anyInt());verify(service,never()).change(any(),any());
 }

 @Test void aPermissionHeldForAnotherModuleIsNotCarriedIntoTheDisplayRead()throws Exception{
  when(service.current(any())).thenReturn(saved());
  mvc.perform(get(DISPLAY).header("Authorization","Bearer stores")).andExpect(status().isOk());
  var seen=ArgumentCaptor.forClass(OperationWorkflow.Actor.class);
  verify(service,times(1)).current(seen.capture());
  assertTrue(seen.getValue().permissions().isEmpty());assertEquals(FAC,seen.getValue().facility());
 }

 @Test void anIdentityWithoutAFacilityOrWithAnUnusableLifetimeIsRefused(){
  assertEquals("identity_denied",refusal(get(DISPLAY).header("Authorization","Bearer nofacility")));
  assertEquals("grant_expired",refusal(get(DISPLAY).header("Authorization","Bearer expired")));
  assertEquals("grant_expired",refusal(get(DISPLAY).header("Authorization","Bearer toolong")));
  verifyNoInteractions(service);
 }

 @Test void theFullProfileItsHistoryAndItsChangeStayBehindTheWorkforceGrant(){
  // the same member token that reads the display values is refused everywhere else: it holds no module permission
  assertEquals("grant_denied",refusal(get(PROFILE).header("Authorization","Bearer member")));
  assertEquals("grant_denied",refusal(get(PROFILE+"/history").header("Authorization","Bearer member")));
  assertEquals("grant_denied",refusal(put(PROFILE).contentType(MediaType.APPLICATION_JSON).content("{}").header("Authorization","Bearer member")));
  verifyNoInteractions(service);
 }
}
