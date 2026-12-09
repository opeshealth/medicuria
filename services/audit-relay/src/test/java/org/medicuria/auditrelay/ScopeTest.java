package org.medicuria.auditrelay;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.nio.file.Path;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** A tenant-scoped source (the clinical database) is read with the tenant, every other source with the cell. */
class ScopeTest {
 private final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID(),tenant=UUID.randomUUID();
 private final Registry.Sources reg=Registry.load(Path.of("config","sources.json"));
 private Registry.Source source(String key){return reg.sources().stream().filter(s->s.key().equals(key)).findFirst().orElseThrow();}

 @Test void tenantScopedSourceIsReadWithTheTenant(){
  var scope=new Evidence.Scope(cell,facility,tenant);
  assertEquals(tenant,scope.first(source("clinical.read")));
  assertEquals(tenant,scope.first(source("m03.consultation")));
  assertEquals(cell,scope.first(source("m28.analytics")));
 }
 @Test void withoutATenantTheCellIsUsedAsBefore(){
  var scope=new Evidence.Scope(cell,facility);
  assertEquals(cell,scope.first(source("clinical.read")));
  assertEquals(cell,scope.first(source("m28.analytics")));
 }
 @Test void streamIdentityDoesNotDependOnTheTenant(){
  assertEquals(Evidence.streamId(source("clinical.read"),new Evidence.Scope(cell,facility)),Evidence.streamId(source("clinical.read"),new Evidence.Scope(cell,facility,tenant)));
 }
}
