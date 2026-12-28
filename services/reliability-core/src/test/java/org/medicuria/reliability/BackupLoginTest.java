package org.medicuria.reliability;

import static org.junit.jupiter.api.Assertions.*;

import java.util.*;
import org.junit.jupiter.api.Test;

/** A backup gives up on a login that gets no answer, but never on a long read. Needs no database. */
class BackupLoginTest{
 @Test void theLoginIsBoundedAndTheReadingIsNot(){
  var p=BackupConfig.login("reader","test-only");
  assertEquals(List.of("reader","10","10","true"),List.of(p.getProperty("user"),p.getProperty("loginTimeout"),p.getProperty("connectTimeout"),p.getProperty("tcpKeepAlive")));
  assertNull(p.getProperty("socketTimeout"));
 }
}
