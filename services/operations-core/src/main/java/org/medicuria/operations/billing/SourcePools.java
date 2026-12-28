package org.medicuria.operations.billing;

import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.Map;
import java.util.Properties;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Small pools for the M19 read-only source logins (clinical and pharmacy databases). The capture workers used to open a new
 * connection (TCP, TLS, authentication, placement options) for every source of every run.
 *
 * Safe to pool: the workers set their scope with set_config(..., true), which ends with the transaction, and Hikari rolls back
 * and resets auto-commit and read-only when a connection is returned, so nothing passes from one borrower to the next.
 * Size: MEDICURIA_M19_CAPTURE_POOL_SIZE (install setting, default 2, range 1..10) per source database.
 */
final class SourcePools {
 static final String SIZE_SETTING="MEDICURIA_M19_CAPTURE_POOL_SIZE";
 private static final Map<String,HikariDataSource> POOLS=new ConcurrentHashMap<>();
 private SourcePools(){}

 /** placements: the M39 cell placement; its options are set on the pool itself, not only taken from the login properties. */
 static Connection borrow(String url,Properties connect,org.medicuria.operations.CellPlacements placements)throws SQLException{
  String key=url+"\u0000"+connect.getProperty("user")+"\u0000"+connect.getProperty("options","");
  return POOLS.computeIfAbsent(key,k->create(url,connect,placements)).getConnection();
 }

 static int size(Map<String,String> env){
  String raw=env.get(SIZE_SETTING);
  if(raw==null||raw.isBlank())return 2;
  try{return Math.max(1,Math.min(10,Integer.parseInt(raw.trim())));}catch(NumberFormatException e){return 2;}
 }

 /** A pool that opens no connection until it is needed, so a source database that is down never stops the start of this service. */
 private static HikariDataSource create(String url,Properties connect,org.medicuria.operations.CellPlacements placements){
  return new HikariDataSource(config(url,connect,placements));
 }
 static HikariConfig config(String url,Properties connect,org.medicuria.operations.CellPlacements placements){
  HikariConfig c=new HikariConfig();
  c.setPoolName("m19-source-"+POOLS.size());
  c.setJdbcUrl(url);
  c.setDataSourceProperties(connect);
  // Without these limits one connection that was being opened when the database stopped is waited for without end. A value in the address or in connect wins.
  Map.of("loginTimeout","10","connectTimeout","10","socketTimeout","300","tcpKeepAlive","true").forEach(c.getDataSourceProperties()::putIfAbsent);
  // M39 write fence: every pooled connection carries the cell placement options.
  if(placements.declared())c.addDataSourceProperty("options",placements.options());
  c.setMaximumPoolSize(size(System.getenv()));
  c.setMinimumIdle(0);
  c.setConnectionTimeout(10_000);      // same bound as the former DriverManager login timeout
  c.setIdleTimeout(300_000);
  c.setMaxLifetime(600_000);           // a failover never leaves long-lived connections on an old leader
  c.setKeepaliveTime(120_000);
  c.setInitializationFailTimeout(-1);
  return c;
 }
}
