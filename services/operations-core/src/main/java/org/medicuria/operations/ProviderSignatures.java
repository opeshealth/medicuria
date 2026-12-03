package org.medicuria.operations;

import java.util.Optional;

/** Holder so Spring does not treat an absent verifier as a missing optional bean. Empty = callbacks disabled. */
public record ProviderSignatures(Optional<ProviderSignature> value){}
