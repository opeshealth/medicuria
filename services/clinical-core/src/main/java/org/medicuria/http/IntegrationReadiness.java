package org.medicuria.http;
import java.util.*;
import java.util.function.BooleanSupplier;
/** Is everything the service needs working now? True only when each check that was set up has just passed. One failed check makes the whole answer false. */
public final class IntegrationReadiness {
 private final List<BooleanSupplier> checks;
 public IntegrationReadiness(List<BooleanSupplier> checks){
  if(checks==null||checks.size()<3||checks.stream().anyMatch(Objects::isNull))throw new IllegalArgumentException("Identity, database and audit checks required");
  this.checks=List.copyOf(checks);
 }
 public boolean ready(){for(var check:checks){try{if(!check.getAsBoolean())return false;}catch(Exception e){return false;}}return true;}
 public static IntegrationReadiness unavailable(){return new IntegrationReadiness(List.of(()->false,()->false,()->false));}
}
