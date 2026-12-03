package org.medicuria.operations;

import java.util.Optional;

/** Holder so Spring does not treat an absent verifier as a missing optional bean. Empty = callbacks disabled. */
public record ProviderSignatures(Optional<ProviderSignature> value){
 /** For the M37-S03 settings screen: whether receipt keys are set and how many, never a key id or secret. */
 public java.util.Map<String,Object> status(){int n=value.map(ProviderSignature::keyCount).orElse(0);return java.util.Map.of("configured",n>0,"keyCount",n);}
}
