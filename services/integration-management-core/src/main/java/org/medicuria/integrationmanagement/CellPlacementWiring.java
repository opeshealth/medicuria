package org.medicuria.integrationmanagement;

import com.zaxxer.hikari.HikariDataSource;
import java.sql.Connection;
import java.sql.SQLException;
import javax.sql.DataSource;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.SmartInitializingSingleton;
import org.springframework.beans.factory.config.BeanPostProcessor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;

/**
 * GENERATED from tools/m39_cell_write_fence/CellPlacementWiring.java.tmpl by generate.py. Do not edit: the drift check refuses a hand-made difference.
 *
 * Puts the M39 placement declaration on the service's connection pool before its first connection, and refuses a fleet start on a database that is not fully
 * fenced. Without MEDICURIA_CELL_PLACEMENTS it changes nothing.
 */
@Configuration(proxyBeanMethods=false)
class CellPlacementWiring {
 @Bean static CellPlacements cellPlacements(Environment settings){return CellPlacements.from(settings::getProperty);}
 @Bean static BeanPostProcessor cellPlacementDeclaration(Environment settings){
  CellPlacements placements=CellPlacements.from(settings::getProperty);
  return new BeanPostProcessor(){
   @Override public Object postProcessBeforeInitialization(Object bean,String name){
    if(placements.declared()&&bean instanceof HikariDataSource pool)pool.addDataSourceProperty("options",placements.options());
    return bean;
   }
  };
 }
 @Bean SmartInitializingSingleton cellFenceCoverage(CellPlacements placements,ObjectProvider<DataSource> source){
  return ()->{
   if(!placements.declared())return;
   try(Connection c=source.getObject().getConnection()){placements.verify(c);}
   catch(SQLException e){throw new IllegalStateException("cell_fence_unavailable");}
  };
 }
}
