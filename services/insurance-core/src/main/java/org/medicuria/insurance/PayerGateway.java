package org.medicuria.insurance;

import java.util.UUID;

/**
 * Outbound payer exchange (authorization request, claim, appeal). Fail-closed: with no configured payer endpoint the default throws
 * "payer_endpoint_not_configured" BEFORE any state changes (the surrounding transaction rolls back). No protocol, payload format or
 * endpoint is invented here; a deployment supplies an implementation wired to a payer contract (via M35 interfaces).
 */
public interface PayerGateway {
 enum Kind{AUTHORIZATION,CLAIM,APPEAL}
 /** Returns the payer/intermediary receipt reference. contentSha256 binds the exact immutable content that was sent. */
 String send(Kind kind,UUID payerId,UUID aggregateId,String contentSha256,UUID commandId);

 final class Unconfigured implements PayerGateway{
  @Override public String send(Kind k,UUID p,UUID a,String sha,UUID cmd){throw new InsuranceApplication.Problem("payer_endpoint_not_configured");}
 }
}
