package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockServletContext;
import org.springframework.security.core.authority.AuthorityUtils;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.support.AnnotationConfigWebApplicationContext;
import org.springframework.web.servlet.config.annotation.EnableWebMvc;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;

/**
 * Spring-level wiring of M37 WITHOUT a database: the real NotificationConfig builds the real bean graph (collaborators that
 * need a live database or issuer are Mockito stand-ins) and the real NotificationDeliveryApi is exercised through MockMvc.
 */
final class NotificationSpringWiringTest {
 @Configuration(proxyBeanMethods=false)
 static class Collaborators {
  @Bean OperationsStore store(){return mock(OperationsStore.class);}
  @Bean JdbcTemplate jdbc(){return mock(JdbcTemplate.class);}
  @Bean OperationsConnectorService connector(){return mock(OperationsConnectorService.class);}
  @Bean JsonMapper json(){return JsonMapper.builder().build();}
 }

 @Test void realConfigurationWiresAFailClosedProductionGraphByDefault(){
  try(var ctx=new AnnotationConfigApplicationContext(Collaborators.class,NotificationConfig.class)){
   assertInstanceOf(NotificationDispatcher.FailClosed.class,ctx.getBean(NotificationDispatcher.class));      // no provider URL configured
   assertTrue(ctx.getBean(ProviderSignatures.class).value().isEmpty());                                       // no callback keys: callbacks rejected
   assertInstanceOf(RecipientDirectory.Scoped.class,ctx.getBean(RecipientDirectory.class));
   // the M01 patient seam is still the fail-closed default: nothing may be invented without an M01 contract
   assertSame(RecipientDirectory.PatientContactResolver.FAIL_CLOSED,ctx.getBean(RecipientDirectory.PatientContactResolver.class));
   assertNotNull(ctx.getBean(NotificationDeliveryService.class));
  }
 }

 @Test void callbackKeysAreParsedAndMalformedKeysRefuseToStart(){
  var good=new AnnotationConfigApplicationContext();
  good.getEnvironment().getPropertySources().addFirst(new org.springframework.core.env.MapPropertySource("t",Map.of("medicuria.ops.notify.callback-keys","k1="+Base64.getEncoder().encodeToString(new byte[32]))));
  good.register(Collaborators.class,NotificationConfig.class);good.refresh();
  assertTrue(good.getBean(ProviderSignatures.class).value().isPresent());good.close();
  var bad=new AnnotationConfigApplicationContext();
  bad.getEnvironment().getPropertySources().addFirst(new org.springframework.core.env.MapPropertySource("t",Map.of("medicuria.ops.notify.callback-keys","no-equals-sign")));
  bad.register(Collaborators.class,NotificationConfig.class);
  assertThrows(RuntimeException.class,bad::refresh);
 }

 static WorkforceAdmission admission;static NotificationDeliveryService service;
 @Configuration @EnableWebMvc
 static class Web {
  @Bean WorkforceAdmission admission(){return admission;}
  @Bean NotificationDeliveryService service(){return service;}
  @Bean ProviderSignatures signatures(){return new ProviderSignatures(Optional.empty());}
  @Bean NotificationDeliveryApi api(WorkforceAdmission a,NotificationDeliveryService s,ProviderSignatures p){return new NotificationDeliveryApi(a,s,p);}
 }
 @Test void scheduleAndPreferenceRoutesParseRequestsAndMapViolationsToAdmissionAndService(){
  admission=mock(WorkforceAdmission.class);service=mock(NotificationDeliveryService.class);
  var actor=new OperationWorkflow.Actor(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),Set.of("m37:retry","m37:approve"));
  var jwt=Jwt.withTokenValue("t").header("alg","none").subject(actor.actor().toString()).claim("scope","x").build();
  when(admission.requireAuthoritativeGrant(jwt)).thenReturn(actor);
  var ctx=new AnnotationConfigWebApplicationContext();ctx.setServletContext(new MockServletContext());ctx.register(Web.class);ctx.refresh();
  try{
   var api=ctx.getBean(NotificationDeliveryApi.class);
   var mapping=ctx.getBean(org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping.class);
   var paths=new HashSet<String>();
   mapping.getHandlerMethods().forEach((k,v)->{if(v.getBeanType()==NotificationDeliveryApi.class)paths.addAll(k.getPatternValues());});
   assertTrue(paths.contains("/api/v1/operations/connectors/M37/{itemId}/schedule"));
   assertTrue(paths.contains("/api/v1/operations/connectors/M37/preferences"));
   UUID item=UUID.randomUUID();String at=Instant.now().plusSeconds(3600).toString();
   assertEquals(204,api.schedule(item,new NotificationDeliveryApi.ScheduleRequest(at),jwt).getStatusCode().value());
   verify(service).schedule(actor,item,Instant.parse(at));
   reset(service);
   var bad=assertThrows(WorkflowViolation.class,()->api.schedule(item,new NotificationDeliveryApi.ScheduleRequest("tomorrow"),jwt));
   assertEquals("invalid_schedule",bad.getMessage());verifyNoInteractions(service);
   assertEquals(204,api.preference(new NotificationDeliveryApi.PreferenceRequest("staff:x","sms",true,false,"ops","fr"),jwt).getStatusCode().value());
   verify(service).setPreference(actor,"staff:x","sms",true,false,"ops","fr");
   doThrow(new WorkflowViolation("recipient_not_rostered")).when(service).setPreference(any(),any(),any(),anyBoolean(),anyBoolean(),any(),any());
   assertEquals("recipient_not_rostered",assertThrows(WorkflowViolation.class,
    ()->api.preference(new NotificationDeliveryApi.PreferenceRequest("staff:y","sms",true,false,"ops","en"),jwt)).getMessage());
  }finally{ctx.close();}
 }
}
