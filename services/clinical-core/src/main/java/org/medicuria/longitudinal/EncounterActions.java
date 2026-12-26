package org.medicuria.longitudinal;

import java.time.*;
import java.util.*;
import static org.medicuria.longitudinal.ClinicalCaseCore.*;
import static org.medicuria.longitudinal.ClinicalActionInput.*;

/** M04 encounter / ADT domain actions. Patient and facility identity originate only in the trusted Scope.
 *  What is still open before a discharge (tests, results, medicines) is a read of its own, {@link OpenOrders}: it informs the doctor and never holds the discharge. */
public final class EncounterActions {
    private EncounterActions(){}
    public static final List<String> OPERATIONS=List.of(
       "encounter.checkin", "encounter.activate", "encounter.assign_clinician", "encounter.join_team",
       "encounter.leave_team", "encounter.change_responsible", "encounter.request_admission",
       "encounter.approve_admission", "encounter.propose_bed", "encounter.release_bed_proposal",
       "encounter.record_room", "encounter.record_location", "encounter.request_transfer",
       "encounter.accept_transfer", "encounter.cancel_transfer", "encounter.record_accepted_transfer",
       "encounter.record_leave", "encounter.record_return", "encounter.submit_discharge_plan",
       "encounter.authorize_discharge"
    );
    /** Which steps the requester may finish alone at this facility (rules encounter.admission_second_person and encounter.transfer_second_person are off).
     *  The requester still needs the right to approve or accept; the record names them as requester and the audit names who did each step. */
    public record Alone(boolean admission,boolean transfer){public static final Alone NONE=new Alone(false,false);}
    public static Result run(ClinicalCaseCore engine,Scope scope,Actor actor,Command command,
                             String operation,Map<String,String> input){
        return run(engine,scope,actor,command,operation,input,Alone.NONE);
    }
    /** Each action takes exactly the fields named here; a missing or extra field is refused. */
    static Result run(ClinicalCaseCore engine,Scope scope,Actor actor,Command command,
                             String operation,Map<String,String> input,Alone alone){
        return run(engine,scope,actor,command,operation,input,alone,"encounter.write",tx->{});
    }
    /** @param capability the right this step is taken with; @param admission asked in the writing transaction, throwing refuses and writes nothing */
    static Result run(ClinicalCaseCore engine,Scope scope,Actor actor,Command command,
                             String operation,Map<String,String> input,Alone alone,String capability,java.util.function.Consumer<Persistence.Tx> admission){
        if(!OPERATIONS.contains(operation))throw new IllegalArgumentException("unknown encounter action");
        Map<String,String> in=switch(operation) {
            case "encounter.checkin" -> validateExact(input);
            case "encounter.activate" -> validateExact(input);
            case "encounter.assign_clinician" -> validateExact(input,"clinicianId");
            case "encounter.join_team" -> validateExact(input,"clinicianId");
            case "encounter.leave_team" -> validateExact(input,"clinicianId");
            case "encounter.change_responsible" -> validateExact(input,"clinicianId");
            case "encounter.request_admission" -> validateExact(input,"reason");
            case "encounter.approve_admission" -> validateExact(input);
            case "encounter.propose_bed" -> validateExact(input,"bedId");
            case "encounter.release_bed_proposal" -> validateExact(input);
            case "encounter.record_room" -> validateExact(input,"room");
            case "encounter.record_location" -> validateExact(input,"location");
            case "encounter.request_transfer" -> validateExact(input,"destinationId");
            case "encounter.accept_transfer" -> validateExact(input);
            case "encounter.cancel_transfer" -> validateExact(input);
            case "encounter.record_accepted_transfer" -> validateExact(input);
            case "encounter.record_leave" -> validateExact(input);
            case "encounter.record_return" -> validateExact(input);
            case "encounter.submit_discharge_plan" -> validateExact(input,"plan");
            case "encounter.authorize_discharge" -> validateExact(input,"authority");
            default -> throw new IllegalArgumentException("unknown action");
        };
        return engine.execute(scope,actor,command,capability,operation,canonical(in),s->apply(s,actor,command,operation,in,alone),admission);
    }
    /**
     * The rules of the visit. Each action is allowed only in certain stages. The person who approves or accepts is not the one who asked, unless the
     * hospital switched that rule off.
     */
    private static void apply(State s,Actor a,Command c,String op,Map<String,String> in,Alone alone){
        switch(op){
            case "encounter.checkin" -> {require(s.stage==Stage.PLANNED&&s.checkedInAt==null);
                s.checkedInAt=c.at();}
            case "encounter.activate" -> {require(s.stage==Stage.PLANNED&&s.checkedInAt!=null);
                s.stage=Stage.ACTIVE;s.startedAt=c.at();}
            case "encounter.assign_clinician" -> {require(s.stage==Stage.ACTIVE&&s.responsible==null);
                a.require("encounter.assign");s.responsible=requiredId(in,"clinicianId");s.careTeam.add(s.responsible);}
            case "encounter.join_team" -> {require(s.stage==Stage.ACTIVE);
                require(s.careTeam.add(requiredId(in,"clinicianId")));}
            case "encounter.leave_team" -> {require(s.stage==Stage.ACTIVE);
                var id=requiredId(in,"clinicianId");forbid(id.equals(s.responsible));require(s.careTeam.remove(id));}
            case "encounter.change_responsible" -> {require(s.stage==Stage.ACTIVE);
                a.require("encounter.assign");var id=requiredId(in,"clinicianId");require(s.careTeam.contains(id));s.responsible=id;}
            case "encounter.request_admission" -> {require(s.stage==Stage.ACTIVE&&!s.admissionRequested);
                s.admissionReason=required(in,"reason",1000);s.admissionRequested=true;s.admissionRequester=a.id();
                // No second person at this hospital: the doctor's request is the decision, and the bed can be given at once.
                if(alone.admission()&&a.capabilities().contains("encounter.admission.approve"))s.admissionApproved=true;}
            case "encounter.approve_admission" -> {// Alone: approving what is already approved changes nothing, so a screen or import that still sends both steps works.
                require(s.stage==Stage.ACTIVE&&s.admissionRequested&&(!s.admissionApproved||alone.admission()));
                a.require("encounter.admission.approve");if(!alone.admission())forbid(a.id().equals(s.admissionRequester));s.admissionApproved=true;}
            case "encounter.propose_bed" -> {require(s.stage==Stage.ACTIVE&&s.admissionApproved&&s.bedReservation==null);
                // This is NOT a bed reservation or occupancy; external bed authority must provide cross-case atomic booking.
                s.bedReservation=requiredId(in,"bedId");}
            case "encounter.release_bed_proposal" -> {require(s.stage==Stage.ACTIVE&&s.bedReservation!=null);
                s.bedReservation=null;}
            case "encounter.record_room" -> {require(s.stage==Stage.ACTIVE);
                s.room=required(in,"room",128);}
            case "encounter.record_location" -> {require(s.stage==Stage.ACTIVE);
                s.location=required(in,"location",128);}
            case "encounter.request_transfer" -> {require(s.stage==Stage.ACTIVE&&!s.transferRequested);
                s.transferDestination=requiredId(in,"destinationId");
                s.transferRequested=true;s.transferRequester=a.id();
                s.transferAccepted=alone.transfer()&&a.capabilities().contains("encounter.transfer.accept");}
            case "encounter.accept_transfer" -> {require(s.stage==Stage.ACTIVE&&s.transferRequested&&(!s.transferAccepted||alone.transfer()));
                a.require("encounter.transfer.accept");if(!alone.transfer())forbid(a.id().equals(s.transferRequester));s.transferAccepted=true;}
            case "encounter.cancel_transfer" -> {require(s.stage==Stage.ACTIVE&&s.transferRequested);
                s.transferRequested=false;s.transferAccepted=false;s.transferDestination=null;s.transferRequester=null;}
            case "encounter.record_accepted_transfer" -> {require(s.stage==Stage.ACTIVE&&s.transferRequested&&s.transferAccepted);
                // Facility transfer requires a separate cross-cell transaction; here only the accepted request is recorded.
                s.location="transfer-accepted:"+s.transferDestination;
                s.transferRequested=false;s.transferAccepted=false;s.transferDestination=null;s.transferRequester=null;}
            case "encounter.record_leave" -> {require(s.stage==Stage.ACTIVE&&!s.onLeave);s.onLeave=true;}
            case "encounter.record_return" -> {require(s.stage==Stage.ACTIVE&&s.onLeave);s.onLeave=false;}
            case "encounter.submit_discharge_plan" -> {require(s.stage==Stage.ACTIVE&&!s.onLeave&&s.responsible!=null);
                s.dischargePlan=required(in,"plan",4096);s.stage=Stage.DISCHARGE_PLANNED;}
            case "encounter.authorize_discharge" -> {require(s.stage==Stage.DISCHARGE_PLANNED&&!s.onLeave);
                a.require("encounter.discharge.authorize");s.dischargeAuthority=required(in,"authority",256);
                s.dischargeAuthorized=true;s.dischargeAt=c.at();s.stage=Stage.DISCHARGED;}
            default -> throw new IllegalArgumentException("unknown encounter operation");
        }
    }
}
