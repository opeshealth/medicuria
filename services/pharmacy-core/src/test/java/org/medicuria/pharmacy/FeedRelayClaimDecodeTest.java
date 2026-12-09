package org.medicuria.pharmacy;

import java.lang.reflect.Proxy;
import java.sql.ResultSet;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

/** Independent review 2026-12-09 report 02: a claimed delivery with an order_ref but NULL order_version must not decode as version 0. */
final class FeedRelayClaimDecodeTest {
 static ResultSet row(Object... cols){
  boolean[] lastNull={false};
  return (ResultSet)Proxy.newProxyInstance(ResultSet.class.getClassLoader(),new Class<?>[]{ResultSet.class},(p,m,a)->{
   Object v=m.getName().equals("wasNull")?null:cols[(Integer)a[0]-1];
   return switch(m.getName()){
    case "wasNull"->lastNull[0];
    case "getString"->{lastNull[0]=v==null;yield v;}
    case "getInt"->{lastNull[0]=v==null;yield v==null?0:((Number)v).intValue();}
    case "getLong"->{lastNull[0]=v==null;yield v==null?0L:((Number)v).longValue();}
    case "getObject","getTimestamp"->{lastNull[0]=v==null;yield v;}
    default->throw new UnsupportedOperationException(m.getName());
   };
  });
 }
 @Test void nullOrderVersionWithOrderRefStaysNull()throws Exception{
  var r=FeedRelay.claimRow(row(UUID.randomUUID(),"ORDER",UUID.randomUUID(),null,null,1,Timestamp.from(Instant.EPOCH)));
  assertNull(r.orderVersion());
 }
 @Test void presentOrderVersionWithNullDispenseIsKept()throws Exception{
  var r=FeedRelay.claimRow(row(UUID.randomUUID(),"ORDER",UUID.randomUUID(),3L,null,1,Timestamp.from(Instant.EPOCH)));
  assertEquals(3L,r.orderVersion());
 }
}
