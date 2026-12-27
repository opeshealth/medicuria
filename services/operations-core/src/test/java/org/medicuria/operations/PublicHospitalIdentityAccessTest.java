package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import java.util.*;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.mock.web.MockServletContext;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.oauth2.jwt.BadJwtException;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.support.AnnotationConfigWebApplicationContext;
import org.springframework.web.servlet.config.annotation.EnableWebMvc;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * Runs the REAL OperationsSecurity chain with the REAL PublicHospitalIdentityApi; the profile service is mocked. Proves the identity is read
 * without sign-in, for the configured deployment facility only (request values ignored), returns only the public letterhead fields, is
 * cacheable, and answers configured=false without touching the service when no facility is configured. Synthetic values only.
 */
final class PublicHospitalIdentityAccessTest {
 static final UUID CELL=UUID.fromString("11111111-1111-4111-8111-111111111111"),FAC=UUID.fromString("22222222-2222-4222-8222-222222222222"),
  OTHER=UUID.fromString("33333333-3333-4333-8333-333333333333");
 static final String PATH="/api/v1/operations/public/hospital-identity";
 static FacilityProfileService service;static FacilitySettings settings;static Map<String,String> env;

 @Configuration @EnableWebMvc @EnableWebSecurity
 static class Cfg {
  @Bean SecurityFilterChain chain(HttpSecurity http)throws Exception{return new OperationsSecurity().operationsChain(http);}
  @Bean JwtDecoder decoder(){return t->{throw new BadJwtException("no tokens in this test");};}
  @Bean PublicHospitalIdentityApi api(){return new PublicHospitalIdentityApi(service,settings,env);}
 }
 AnnotationConfigWebApplicationContext ctx;MockMvc mvc;
 void start(Map<String,String> e){
  service=mock(FacilityProfileService.class);settings=mock(FacilitySettings.class);env=e;
  ctx=new AnnotationConfigWebApplicationContext();ctx.setServletContext(new MockServletContext());ctx.register(Cfg.class);ctx.refresh();
  mvc=MockMvcBuilders.webAppContextSetup(ctx).addFilters(ctx.getBean("springSecurityFilterChain",jakarta.servlet.Filter.class)).build();
 }
 @AfterEach void down(){if(ctx!=null)ctx.close();}
 static FacilityProfileService.Profile saved(){
  var v=new FacilityProfileService.Values("Synthetic Hospital","XAF","fr","DD/MM/YYYY","24H","Synthetic Road 1","+000 111 222","desk@example.invalid",
   "image/png","bG9nbw==","Synthetic-City","image/png","c2VhbA==","TAX-SYNTH","AUTH-SYNTH");
  return new FacilityProfileService.Profile(true,7,v,UUID.randomUUID().toString(),"2026-01-01T00:00:00Z");
 }

 @Test void readWithoutSignInForTheConfiguredFacilityOnly()throws Exception{
  start(Map.of("MEDICURIA_OPERATIONS_PUBLIC_IDENTITY_CELL",CELL.toString(),"MEDICURIA_OPERATIONS_PUBLIC_IDENTITY_FACILITY",FAC.toString()));
  when(service.current(any())).thenReturn(saved());
  mvc.perform(get(PATH).param("facility",OTHER.toString()).header("X-Medicuria-Facility",OTHER.toString()))
   .andExpect(status().isOk()).andExpect(header().string("Cache-Control","max-age=60, public"))
   .andExpect(jsonPath("$.configured").value(true)).andExpect(jsonPath("$.hospitalName").value("Synthetic Hospital"))
   .andExpect(jsonPath("$.city").value("Synthetic-City")).andExpect(jsonPath("$.address").value("Synthetic Road 1"))
   .andExpect(jsonPath("$.phone").value("+000 111 222")).andExpect(jsonPath("$.email").value("desk@example.invalid"))
   .andExpect(jsonPath("$.sealMediaType").value("image/png")).andExpect(jsonPath("$.sealBase64").value("c2VhbA=="))
   .andExpect(jsonPath("$.defaultLanguage").value("fr"))
   // nothing else of the profile is public
   .andExpect(jsonPath("$.values").doesNotExist()).andExpect(jsonPath("$.taxNumber").doesNotExist()).andExpect(jsonPath("$.logoBase64").doesNotExist())
   .andExpect(jsonPath("$.defaultCurrency").doesNotExist()).andExpect(jsonPath("$.version").doesNotExist()).andExpect(jsonPath("$.changedBy").doesNotExist());
  var seen=ArgumentCaptor.forClass(OperationWorkflow.Actor.class);
  verify(service).current(seen.capture());
  assertEquals(CELL,seen.getValue().cell());assertEquals(FAC,seen.getValue().facility());assertTrue(seen.getValue().permissions().isEmpty());
  verify(service,never()).change(any(),any());verify(service,never()).history(any(),anyInt());
 }

 @Test void fallsBackToTheDeploymentFacility()throws Exception{
  start(Map.of("MEDICURIA_M19_CAPTURE_CELL",CELL.toString(),"MEDICURIA_M19_CAPTURE_FACILITY",FAC.toString()));
  when(service.current(any())).thenReturn(saved());
  mvc.perform(get(PATH)).andExpect(status().isOk()).andExpect(jsonPath("$.configured").value(true));
  var seen=ArgumentCaptor.forClass(OperationWorkflow.Actor.class);
  verify(service).current(seen.capture());assertEquals(FAC,seen.getValue().facility());
 }

 @Test void noConfiguredFacilityGivesNothingAndNeverAsksTheService()throws Exception{
  start(Map.of());
  mvc.perform(get(PATH)).andExpect(status().isOk()).andExpect(jsonPath("$.configured").value(false)).andExpect(jsonPath("$.hospitalName").doesNotExist());
  verifyNoInteractions(service,settings);
 }

 @Test void anUnsavedProfileIsNotConfigured()throws Exception{
  start(Map.of("MEDICURIA_OPERATIONS_PUBLIC_IDENTITY_CELL",CELL.toString(),"MEDICURIA_OPERATIONS_PUBLIC_IDENTITY_FACILITY",FAC.toString()));
  when(service.current(any())).thenReturn(new FacilityProfileService.Profile(false,0,FacilityProfileService.DEFAULTS,null,null));
  when(settings.hospitalDisplay(any())).thenReturn(new FacilitySettings.HospitalDisplay("LARGE",null,null,"Notre texte","hospital-2"));
  mvc.perform(get(PATH)).andExpect(status().isOk()).andExpect(jsonPath("$.configured").value(false))
   .andExpect(jsonPath("$.display.pageSize").value("LARGE")).andExpect(jsonPath("$.display.privacyNoticeFr").value("Notre texte"))
   .andExpect(jsonPath("$.display.staffAppDownload").doesNotExist());
 }

 @Test void onlyGetIsPublic()throws Exception{
  start(Map.of());
  mvc.perform(post(PATH)).andExpect(status().isUnauthorized());
  verifyNoInteractions(service);
 }
}
