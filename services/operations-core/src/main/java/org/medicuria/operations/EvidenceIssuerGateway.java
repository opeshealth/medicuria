package org.medicuria.operations;

import com.zaxxer.hikari.HikariDataSource;
import java.util.Objects;
import java.util.function.Supplier;
import javax.sql.DataSource;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * The only route to the dedicated evidence issuer login. Deliberately not a DataSource bean, so the
 * runtime pool stays the application's sole autowired connection source. With no issuer credentials
 * configured every call fails closed.
 */
public final class EvidenceIssuerGateway {
 static final String ROLE="medicuria_operations_evidence_issuer";
 private final JdbcTemplate jdbc;
 private final TransactionTemplate tx;
 EvidenceIssuerGateway(DataSource source){
  if(source==null){jdbc=null;tx=null;return;}
  jdbc=new JdbcTemplate(source);
  tx=new TransactionTemplate(new DataSourceTransactionManager(source));
 }
 JdbcTemplate jdbc(){return jdbc;}
 /**
  * Runs the work in one transaction of the issuer login, for the actor's cell and facility. The login is checked first: one with more rights
  * than it needs is refused.
  */
 <T> T scoped(OperationWorkflow.Actor actor,Supplier<T> work){
  if(jdbc==null)throw new WorkflowViolation("evidence_issuer_not_configured");
  return Objects.requireNonNull(tx.execute(status->{
   Boolean safe=jdbc.queryForObject(
    "SELECT current_user=? AND rolcanlogin AND NOT rolinherit AND NOT rolsuper AND NOT rolbypassrls "+
    "AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolreplication FROM pg_roles WHERE rolname=current_user",
    Boolean.class,ROLE);
   if(!Boolean.TRUE.equals(safe))throw new WorkflowViolation("database_role_denied");
   jdbc.queryForObject("SELECT set_config('medicuria.cell',?,true)",String.class,actor.cell().toString());
   jdbc.queryForObject("SELECT set_config('medicuria.facility',?,true)",String.class,actor.facility().toString());
   return work.get();
  }));
 }

 @Configuration(proxyBeanMethods=false)
 static class Wiring {
  @Bean(destroyMethod="")
  EvidenceIssuerGateway evidenceIssuerGateway(
    @Value("${medicuria.ops.evidence-issuer.jdbc-url:}") String url,
    @Value("${medicuria.ops.evidence-issuer.username:}") String user,
    @Value("${medicuria.ops.evidence-issuer.password:}") String password,
    CellPlacements placements){
   if(url.isBlank()||user.isBlank()||password.isBlank())return new EvidenceIssuerGateway(null);
   HikariDataSource pool=new HikariDataSource();
   pool.setJdbcUrl(url);pool.setUsername(user);pool.setPassword(password);
   // The same limits as the main pool (application.yml): a database that stops while a connection is opened is not waited for without end.
   pool.addDataSourceProperty("loginTimeout","10");pool.addDataSourceProperty("connectTimeout","10");
   pool.addDataSourceProperty("socketTimeout","300");pool.addDataSourceProperty("tcpKeepAlive","true");
   pool.setMaximumPoolSize(2);pool.setMinimumIdle(0);pool.setInitializationFailTimeout(-1);
   pool.setPoolName("evidence-issuer");
   if(placements.declared())pool.addDataSourceProperty("options",placements.options());
   return new EvidenceIssuerGateway(pool);
  }
 }
}
