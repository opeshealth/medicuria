package org.medicuria.auditcore;

import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import static org.junit.jupiter.api.Assertions.*;

/** Gap register B19: an exception no handler names leaves as this service's error shape with nothing internal; framework exceptions keep their own status. No database. */
final class LastResortErrorTest {
 private final AuditPlatform.Errors errors=new AuditPlatform.Errors();

 @Test void anUnexpectedExceptionBecomesA500WithNoInternals()throws Exception{
  var answer=errors.unexpected(new IllegalStateException("jdbc:postgresql://db.internal/audit password=synthetic"));
  assertEquals(500,answer.getStatusCode().value());
  assertEquals(Map.of("error","internal_error"),answer.getBody());
  assertEquals("no-store",answer.getHeaders().getFirst("Cache-Control"));
 }
 @Test void frameworkAndSecurityExceptionsArePassedOnUnchanged(){
  var notFound=new ResponseStatusException(HttpStatus.NOT_FOUND);
  assertSame(notFound,assertThrows(ResponseStatusException.class,()->errors.unexpected(notFound)));
  var denied=new org.springframework.security.access.AccessDeniedException("x");
  assertSame(denied,assertThrows(org.springframework.security.access.AccessDeniedException.class,()->errors.unexpected(denied)));
  var io=new java.io.IOException("client went away");
  assertSame(io,assertThrows(java.io.IOException.class,()->errors.unexpected(io)));
 }
}
