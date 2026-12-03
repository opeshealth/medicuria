package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.lang.reflect.Constructor;
import java.lang.reflect.Modifier;
import java.util.Arrays;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/** Spring refuses to start operations-core if a multi-constructor bean does not mark which constructor to inject. */
class TransportServiceWiringTest {
 @Test
 void exactlyTheThreeArgumentPublicConstructorIsInjected(){
  Constructor<?>[] marked=Arrays.stream(TransportService.class.getDeclaredConstructors())
   .filter(c->c.isAnnotationPresent(Autowired.class)).toArray(Constructor[]::new);
  assertEquals(1,marked.length);
  assertEquals(3,marked[0].getParameterCount());
  assertTrue(Modifier.isPublic(marked[0].getModifiers()));
 }
}
