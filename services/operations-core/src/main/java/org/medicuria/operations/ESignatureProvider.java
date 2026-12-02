package org.medicuria.operations;

import java.util.UUID;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * Port to an external e-signature provider. A provider only accepts a request to sign: the document is signed when an
 * independent issuer records verified_signature evidence, so nothing returned here can complete a signature.
 * No provider ships; without one every request fails closed.
 */
public interface ESignatureProvider {
 record SignatureRequest(UUID documentId,String contentDigest,UUID signerActorId,String language){}
 record Accepted(String providerRequestRef){}
 Accepted request(SignatureRequest request);

 final class NotConfigured implements ESignatureProvider{
  @Override public Accepted request(SignatureRequest request){throw new WorkflowViolation("esignature_provider_not_configured");}
 }
 @Configuration(proxyBeanMethods=false)
 class DefaultConfiguration{
  @Bean @ConditionalOnMissingBean(ESignatureProvider.class) ESignatureProvider notConfiguredESignatureProvider(){return new NotConfigured();}
 }
}
