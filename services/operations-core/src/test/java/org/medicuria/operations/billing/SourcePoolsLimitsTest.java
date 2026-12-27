package org.medicuria.operations.billing;

import static org.junit.jupiter.api.Assertions.*;

import java.util.*;
import org.junit.jupiter.api.Test;

/** A database that stops while a connection is opened or read is given up, not waited for without end. Needs no database. */
class SourcePoolsLimitsTest{
 @Test void aSourcePoolHasLimits(){
  var none=org.medicuria.operations.CellPlacements.from(k->null);
  var p=SourcePools.config("jdbc:postgresql://db/x",none.connect("reader","test-only"),none).getDataSourceProperties();
  assertEquals("reader",p.getProperty("user"));
  assertEquals(List.of("10","10","300","true"),List.of(p.getProperty("loginTimeout"),p.getProperty("connectTimeout"),p.getProperty("socketTimeout"),p.getProperty("tcpKeepAlive")));
 }
}
