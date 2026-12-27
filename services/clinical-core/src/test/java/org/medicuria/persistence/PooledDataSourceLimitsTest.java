package org.medicuria.persistence;

import static org.junit.jupiter.api.Assertions.*;

import java.util.*;
import org.junit.jupiter.api.Test;

/** A database that stops while a connection is opened or read is given up, not waited for without end. Needs no database. */
class PooledDataSourceLimitsTest{
 private static Properties of(Properties connect){return PooledDataSource.config("test","jdbc:postgresql://db/x",connect,2,0).getDataSourceProperties();}
 @Test void everyPoolHasLimitsAndTheCallersOwnOnesWin(){
  var p=of(new Properties());
  assertEquals(List.of("10","10","300","true"),List.of(p.getProperty("loginTimeout"),p.getProperty("connectTimeout"),p.getProperty("socketTimeout"),p.getProperty("tcpKeepAlive")));
  var own=new Properties();own.setProperty("connectTimeout","4");own.setProperty("socketTimeout","25");
  p=of(own);
  assertEquals(List.of("10","4","25"),List.of(p.getProperty("loginTimeout"),p.getProperty("connectTimeout"),p.getProperty("socketTimeout")));
  assertEquals(2,own.size(),"the caller's settings stay as they were");
 }
}
