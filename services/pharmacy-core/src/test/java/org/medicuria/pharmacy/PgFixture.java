package org.medicuria.pharmacy;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.Statement;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Function;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

/** Disposable PostgreSQL schema for M13 tests. Opt-in via MEDICURIA_PHARMACY_PG_TEST=1. SYNTHETIC data only. */
final class PgFixture {
 private PgFixture(){}
 static final String RUNTIME_PASSWORD="m13-ci-only";
 static String url(){return System.getenv("MEDICURIA_PHARMACY_TEST_JDBC_URL");}
 static DriverManagerDataSource runtime(){return new DriverManagerDataSource(url(),"medicuria_pharmacy_runtime",RUNTIME_PASSWORD);}
 static DriverManagerDataSource admin(){return new DriverManagerDataSource(url(),System.getenv("MEDICURIA_PHARMACY_TEST_ADMIN_USER"),System.getenv("MEDICURIA_PHARMACY_TEST_ADMIN_PASSWORD"));}

 /** Mutable environment behind the module gate, so tests can prove the default and every partial configuration. */
 static final class GateEnv implements Function<String,String> {
  final ConcurrentHashMap<String,String> values=new ConcurrentHashMap<>();
  void enable(){values.put(PharmacyModuleGate.ENABLED_ENV,"true");values.put(PharmacyModuleGate.AUTHORIZATION_REF_ENV,"SYNTHETIC-TEST-AUTH-0001");}
  @Override public String apply(String key){return values.get(key);}
 }

 static void applySchema()throws Exception{
  var ds=admin();
  var a=new JdbcTemplate(ds);
  a.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_pharmacy_runtime') THEN "+
   "CREATE ROLE medicuria_pharmacy_runtime LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS PASSWORD '"+RUNTIME_PASSWORD+"'; END IF; END $$");
  a.execute("DROP SCHEMA IF EXISTS medicuria_pharmacy CASCADE");
  try(Connection c=ds.getConnection();Statement s=c.createStatement()){
   for(String dir:new String[]{"db/migration","db/runtime-authority"})
    try(var files=Files.list(Path.of(dir))){
     for(Path f:files.filter(p->p.toString().endsWith(".sql")).sorted(java.util.Comparator.comparingInt(p->Integer.parseInt(p.getFileName().toString().replaceAll("^[VR](\\d+).*","$1")))).toList())s.execute(Files.readString(f));
    }
  }
 }
}
