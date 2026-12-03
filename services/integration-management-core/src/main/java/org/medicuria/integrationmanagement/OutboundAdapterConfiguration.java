package org.medicuria.integrationmanagement;

import java.util.Map;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Registers the network adapters only when explicitly enabled. Endpoints and credentials are deployment configuration
 * (none ship). Enabled but incomplete configuration, or no payload source, stops startup instead of degrading silently;
 * while disabled no adapter is registered and every delivery records NOT_CONFIGURED.
 */
@Configuration(proxyBeanMethods=false)
@EnableConfigurationProperties({OutboundAdapterConfiguration.Fhir.class,OutboundAdapterConfiguration.Mllp.class})
public class OutboundAdapterConfiguration{
 @ConfigurationProperties("medicuria.integrations.outbound.fhir")
 public record Fhir(boolean enabled,boolean allowLoopbackPlaintext,Map<String,FhirR4HttpOutboundAdapter.Endpoint> endpoints){}
 @ConfigurationProperties("medicuria.integrations.outbound.mllp")
 public record Mllp(boolean enabled,boolean allowLoopbackPlaintext,Map<String,Hl7MllpOutboundAdapter.Endpoint> endpoints){}

 @Bean @ConditionalOnProperty(prefix="medicuria.integrations.outbound.fhir",name="enabled",havingValue="true")
 OutboundAdapter fhirR4HttpOutboundAdapter(Fhir config,ObjectProvider<OutboundPayloadSource> source){
  return new FhirR4HttpOutboundAdapter(config.endpoints(),source.getIfUnique(),config.allowLoopbackPlaintext());
 }
 @Bean @ConditionalOnProperty(prefix="medicuria.integrations.outbound.mllp",name="enabled",havingValue="true")
 OutboundAdapter hl7MllpOutboundAdapter(Mllp config,ObjectProvider<OutboundPayloadSource> source){
  return new Hl7MllpOutboundAdapter(config.endpoints(),source.getIfUnique(),config.allowLoopbackPlaintext());
 }
}
