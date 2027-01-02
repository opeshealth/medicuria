package org.medicuria.security;

import java.util.AbstractSet;
import java.util.Iterator;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

/**
 * The care scope "every patient registered at this facility", with the patients named beside it. It answers like any other list of patients.
 * It also says what it stands for, so a list query can ask the registry itself (registration.api.PatientScopeSql) instead of receiving every
 * patient id: with tens of thousands of patients that list is megabytes long. Only the code that read the registry may build one.
 */
public final class FacilityPatients extends AbstractSet<UUID> {
 private final UUID tenant,facility;
 private final Set<UUID> registered,named;
 /** @param registered what the registry of this facility holds; @param also patients named for this person; kept only where the registry does not hold them */
 public FacilityPatients(UUID tenant,UUID facility,Set<UUID> registered,Set<UUID> also){
  this.tenant=Objects.requireNonNull(tenant);this.facility=Objects.requireNonNull(facility);
  this.registered=Set.copyOf(registered);
  var extra=new java.util.HashSet<UUID>();
  for(UUID p:also)if(!this.registered.contains(p))extra.add(p);
  this.named=Set.copyOf(extra);
 }
 /** The patients beside the registry: the only ones a query must be told. */
 public Set<UUID> named(){return named;}
 /** True for the scope of exactly this facility. */
 public boolean of(UUID t,UUID f){return tenant.equals(t)&&facility.equals(f);}
 @Override public boolean contains(Object o){return o instanceof UUID p&&(registered.contains(p)||named.contains(p));}
 @Override public int size(){return registered.size()+named.size();}
 @Override public Iterator<UUID> iterator(){return java.util.stream.Stream.concat(registered.stream(),named.stream()).iterator();}
 /** A copy nobody can change; a facility scope is one already and is kept as it is. */
 static Set<UUID> unchangeable(Set<UUID> patients){return patients instanceof FacilityPatients?patients:Set.copyOf(patients);}
}
