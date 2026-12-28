package org.medicuria.integrationmanagement;

import java.sql.SQLException;
import javax.sql.DataSource;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/**
 * Opens the connections to the database as soon as the service is ready. Spring Boot otherwise opens them at the first request, and the first person to
 * open a page after an update waited for it. One connection is taken and given back, in the background: no statement is sent and nothing is read.
 * A database that does not answer is one line in the log; the service runs on and the pool keeps trying by itself (initialization-fail-timeout, application.yml).
 * The same class stands in every Spring service with a database: tests/database_wake_up.test.mjs refuses a service without it or a copy that differs.
 */
@Component
class DatabaseWakeUp {
 private final ObjectProvider<DataSource> databases;
 DatabaseWakeUp(ObjectProvider<DataSource> databases){this.databases=databases;}

 @EventListener(ApplicationReadyEvent.class) void whenReady(){Thread.ofVirtual().name("database-wake-up").start(this::wake);}

 /** Never throws. The line names the kind of fault only, never an address, a login or a message of the database. */
 void wake(){
  try{for(DataSource database:databases)database.getConnection().close();}
  catch(SQLException|RuntimeException e){
   LoggerFactory.getLogger(DatabaseWakeUp.class).warn("database wake-up: no connection yet ({}), the pool keeps trying",e.getClass().getSimpleName());
  }
 }
}
