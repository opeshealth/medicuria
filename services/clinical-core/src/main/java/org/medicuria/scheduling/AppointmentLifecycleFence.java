package org.medicuria.scheduling;
import java.util.*;
/**
 * Conservative M02 appointment lifecycle; terminal states cannot be silently reopened.
 * Reference code: nothing in the running service calls it. Appointments are served by the scheduling service (M02).
 */
public final class AppointmentLifecycleFence {
 public enum State {REQUESTED,CONFIRMED,ARRIVED,FULFILLED,CANCELLED,NO_SHOW}
 /** True when the step exists. Fulfilled, cancelled and no-show are final. */
 public static boolean mayTransition(State from,State to){
 if(from==null||to==null||from==to)return false;
 return switch(from){case REQUESTED -> to==State.CONFIRMED||to==State.CANCELLED;
 case CONFIRMED -> to==State.ARRIVED||to==State.CANCELLED||to==State.NO_SHOW;
 case ARRIVED -> to==State.FULFILLED||to==State.CANCELLED;
 default -> false;};
 }
 public static void require(State from,State to,String reason){
 if(!mayTransition(from,to)||(to==State.CANCELLED&&(reason==null||reason.isBlank())))throw new IllegalStateException("Appointment transition denied");
 }
 private AppointmentLifecycleFence(){}
}
