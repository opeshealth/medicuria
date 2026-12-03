package org.medicuria.integrationmanagement;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mock;

import java.time.Clock;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import tools.jackson.databind.json.JsonMapper;

/** Startup behaviour: nothing is registered unless explicitly configured, and bad configuration stops startup. */
final class OutboundAdapterWiringTest{
 private final ApplicationContextRunner runner=new ApplicationContextRunner()
  .withUserConfiguration(OutboundAdapterConfiguration.class)
  .withBean(JdbcTemplate.class,()->mock(JdbcTemplate.class))
  .withBean(PlatformTransactionManager.class,()->mock(PlatformTransactionManager.class))
  .withBean(JsonMapper.class,()->JsonMapper.builder().build())
  .withBean(Clock.class,Clock::systemUTC)
  .withBean(IntegrationStore.class)
  .withPropertyValues("medicuria.integrations.role=medicuria_integration_runtime");

 @Test void defaultConfigurationStartsWithNoAdapters(){
  runner.run(c->{
   assertNull(c.getStartupFailure());
   assertEquals(0,c.getBeansOfType(OutboundAdapter.class).size());
   assertNotNull(c.getBean(IntegrationStore.class));
  });
 }
 @Test void enabledAdapterWithoutPayloadSourceStopsStartup(){
  runner.withPropertyValues("medicuria.integrations.outbound.fhir.enabled=true",
   "medicuria.integrations.outbound.fhir.endpoints.PARTNER_A.base-url=https://partner.example/fhir",
   "medicuria.integrations.outbound.fhir.endpoints.PARTNER_A.bearer-token=synthetic")
   .run(c->assertNotNull(c.getStartupFailure()));
 }
 @Test void enabledAdapterWithoutEndpointsStopsStartup(){
  runner.withBean(OutboundPayloadSource.class,()->r->Optional.empty())
   .withPropertyValues("medicuria.integrations.outbound.mllp.enabled=true")
   .run(c->assertNotNull(c.getStartupFailure()));
 }
 @Test void completeConfigurationRegistersBothAdapters(){
  runner.withBean(OutboundPayloadSource.class,()->r->Optional.empty())
   .withPropertyValues("medicuria.integrations.outbound.fhir.enabled=true",
    "medicuria.integrations.outbound.fhir.endpoints.PARTNER_A.base-url=https://partner.example/fhir",
    "medicuria.integrations.outbound.fhir.endpoints.PARTNER_A.bearer-token=synthetic",
    "medicuria.integrations.outbound.mllp.enabled=true",
    "medicuria.integrations.outbound.mllp.endpoints.PARTNER_B.host=partner.example",
    "medicuria.integrations.outbound.mllp.endpoints.PARTNER_B.port=2575")
   .run(c->{
    assertNull(c.getStartupFailure());
    assertEquals(java.util.Set.of(FhirR4HttpOutboundAdapter.CODE,Hl7MllpOutboundAdapter.CODE),
     c.getBeansOfType(OutboundAdapter.class).values().stream().map(OutboundAdapter::code).collect(java.util.stream.Collectors.toSet()));
   });
 }
}
