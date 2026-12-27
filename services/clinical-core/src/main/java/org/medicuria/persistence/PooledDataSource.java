package org.medicuria.persistence;

import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import java.util.Map;
import java.util.Properties;
import javax.sql.DataSource;

/**
 * Pooled PostgreSQL connections for clinical-core. Every request used to open a fresh connection (TCP + authentication through the
 * failover proxy, tens of milliseconds), which made patient-scoped list reads take seconds once a facility held hundreds of patients.
 *
 * Safe to pool because clinical-core sets every scope and limit transaction-locally (set_config(..., true), SET LOCAL): nothing
 * outlives a transaction. The pool rolls back and resets auto-commit when a connection is returned, and validates connections, so
 * after a leader change stale connections are replaced instead of reused.
 */
public final class PooledDataSource {
 /**
  * Logback settings for this service (console, INFO, pool warnings only). Not named logback.xml: this jar is put on the classpath of other applications
  * in tests, and a root logback.xml would configure their logging too.
  */
 public static final String LOGGING_RESOURCE="clinical-core-logback.xml";
 static{
  // The pool is the first code of the JDK runtime to log through SLF4J. Without a configuration Logback prints every DEBUG line of the pool.
  if(System.getProperty("logback.configurationFile")==null)System.setProperty("logback.configurationFile",LOGGING_RESOURCE);
 }
 private PooledDataSource(){}
 /**
  * MEDICURIA_DB_POOL_SIZE (install setting, default 10, range 2..200) bounds the connections of the main request pool. The default suits a
  * 4-vCPU host where about twenty services share one PostgreSQL; raise it with max_connections, never beyond it.
  */
 public static DataSource create(String name,String url,Properties connect,Map<String,String> env){
  return create(name,url,connect,size(env,"MEDICURIA_DB_POOL_SIZE",10),2);
 }
 /**
  * A secondary pool (roster, outbox, indexer, relays): its own size, so it does not take a full request pool's worth of connections.
  * The setting named by sizeSetting overrides defaultSize (range 1..200).
  */
 public static DataSource secondary(String name,String url,Properties connect,Map<String,String> env,String sizeSetting,int defaultSize){
  return create(name,url,connect,size(env,sizeSetting,defaultSize),0);
 }
 static int size(Map<String,String> env,String setting,int defaultSize){
  String raw=env.get(setting);
  if(raw==null||raw.isBlank())return defaultSize;
  try{return Math.max(1,Math.min(200,Integer.parseInt(raw.trim())));}catch(NumberFormatException e){return defaultSize;}
 }
 /** One pool with bounded waits. */
 private static DataSource create(String name,String url,Properties connect,int size,int minIdle){
  return new HikariDataSource(config(name,url,connect,size,minIdle));
 }
 static HikariConfig config(String name,String url,Properties connect,int size,int minIdle){
  HikariConfig c=new HikariConfig();
  c.setPoolName(name);
  c.setJdbcUrl(url);
  c.setDataSourceProperties(connect);
  // Without these limits one connection that was being opened when the database stopped is waited for without end, and the pool never recovers. A value
  // in the address or in connect wins. The outbox listener waits 10 seconds at a time under its own limit, so socketTimeout never cuts it.
  Map.of("loginTimeout","10","connectTimeout","10","socketTimeout","300","tcpKeepAlive","true").forEach(c.getDataSourceProperties()::putIfAbsent);
  c.setMaximumPoolSize(size);
  c.setMinimumIdle(Math.min(minIdle,size));
  c.setConnectionTimeout(10_000);   // same bound as the former DriverManager login timeout
  c.setValidationTimeout(3_000);
  c.setIdleTimeout(120_000);
  c.setMaxLifetime(600_000);         // recycle regularly so a failover never leaves long-lived connections on an old leader
  c.setKeepaliveTime(60_000);
  c.setInitializationFailTimeout(-1); // start even while the database leader is changing; requests then fail closed as before
  return c;
 }
}
