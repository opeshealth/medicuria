package org.medicuria.integrationmanagement;

import java.util.Optional;

/**
 * Supplies the exact outbound bytes for a delivery. M35 stores only payload digests, so the bytes come from the owning
 * domain. No implementation ships: enabling a network adapter without one is a startup failure (fail closed).
 * Adapters verify the returned bytes against {@link OutboundAdapter.Request#payloadSha256()} before any network call.
 */
public interface OutboundPayloadSource{
 Optional<byte[]> load(OutboundAdapter.Request request);
}
