package org.medicuria.content;

import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import static org.junit.jupiter.api.Assertions.*;

/** Gap register B19: an exception no handler names leaves as this service's error shape with nothing internal; framework exceptions keep their own status. No database. */
final class LastResortErrorTest {
 private final Platform.Errors errors=new Platform.Errors();

 @Test void anUnexpectedExceptionBecomesA500WithNoInternals()throws Exception{
  var answer=errors.unexpected(new IllegalStateException("jdbc:postgresql://db.internal/content password=synthetic"));
  assertEquals(500,answer.getStatusCode().value());
  assertEquals(Map.of("error","internal_error","details",List.of()),answer.getBody());
  assertEquals("no-store",answer.getHeaders().getFirst("Cache-Control"));
 }
 @Test void frameworkAndSecurityExceptionsArePassedOnUnchanged(){
  var notFound=new ResponseStatusException(HttpStatus.NOT_FOUND);
  assertSame(notFound,assertThrows(ResponseStatusException.class,()->errors.unexpected(notFound)));
  var denied=new org.springframework.security.access.AccessDeniedException("x");
  assertSame(denied,assertThrows(org.springframework.security.access.AccessDeniedException.class,()->errors.unexpected(denied)));
 }
}
