package org.medicuria.production;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import java.util.function.Function;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.imaging.*;
import org.medicuria.imaging.api.*;
import org.medicuria.laboratory.*;
import org.medicuria.laboratory.api.LabOrderReads;
import org.medicuria.longitudinal.api.StayWork;
import org.medicuria.nursing.*;
import org.medicuria.nursing.api.StayTaskReads;
import org.medicuria.security.TrustedAccessContext;

/**
 * Connects the open work of a stay ({@link StayWork}) to the laboratory, imaging and nursing. Each cancellation is the owner's ordinary one, with the
 * person's own right and the reason STAY_ENDED. Both composition roots use this one list.
 */
public final class StayWorks {
 private StayWorks(){}
 private static final String REASON="STAY_ENDED";
 /** How a person's scoped connection is opened. */
 public interface Scoped extends Function<TrustedAccessContext,BedOccupancyJdbc.Connections>{}

 public static List<StayWork> all(Scoped scoped,LabModuleGate lab,ImagingModuleGate imaging,Function<BedOccupancyJdbc.Connections,ImagingJdbc> imagingService,NursingModuleGate nursing,NursingHttpHandler.ScopedShifts shifts){
  return List.of(new Kind("lab",Set.of("lab:read","lab:order"),"lab:order"){
   @Override public boolean on(){return lab.enabled();}
   @Override public List<Line> open(Connection c,TrustedAccessContext a,UUID patient,UUID encounter,int limit)throws SQLException{
    return LabOrderReads.openFor(c,a.tenantId(),a.facilityId(),patient,limit).stream().map(o->new Line(o.orderId(),o.encounterId(),o.state(),o.display(),o.orderedAt(),awaited(o.state()))).toList();
   }
   @Override public void cancel(TrustedAccessContext a,UUID command,UUID id,Instant now){
    try{new LabOrderService(new LabKernel(scoped.apply(a),lab)).cancel(a,command,id,REASON,now);}catch(LabKernel.Refused e){throw new NotCancelled(e.code());}
   }
  },new Kind("imaging",Set.of("imaging:read","imaging:request"),"imaging:cancel"){
   @Override public boolean on(){return imaging.open();}
   @Override public List<Line> open(Connection c,TrustedAccessContext a,UUID patient,UUID encounter,int limit)throws SQLException{
    return ImagingOrderReads.openFor(c,a.tenantId(),a.facilityId(),patient,limit).stream().map(o->new Line(o.orderId(),o.encounterId(),o.state(),o.display(),o.orderedAt(),awaited(o.state()))).toList();
   }
   @Override public void cancel(TrustedAccessContext a,UUID command,UUID id,Instant now){
    int seen=read(scoped,a,c->ImagingRequestVersions.of(c,a.tenantId(),a.facilityId(),id));
    try{imagingService.apply(scoped.apply(a)).cancel(a,command,id,REASON,seen,now);}catch(ImagingRefusal e){throw new NotCancelled(e.code());}
   }
  },new Kind("task",Set.of("nursing_task:read"),"nursing_task:cancel"){
   @Override public boolean on(){return nursing.authorizationRef().isPresent();}
   @Override public List<Line> open(Connection c,TrustedAccessContext a,UUID patient,UUID encounter,int limit)throws SQLException{
    return StayTaskReads.openFor(c,a.tenantId(),a.facilityId(),patient,limit).stream().map(t->new Line(t.taskId(),t.encounterId(),"TASK_OPEN",t.description(),t.dueAt(),true)).toList();
   }
   @Override public void cancel(TrustedAccessContext a,UUID command,UUID id,Instant now){
    long seen=read(scoped,a,c->StayTaskReads.version(c,a.tenantId(),a.facilityId(),id));
    var connections=scoped.apply(a);var beds=new BedOccupancyJdbc(connections);
    try{new NursingTaskJdbc(connections,new NursingContext.Placement(beds),shifts.forActor(a),beds,nursing.authorizationRef().orElseThrow(()->new NotCancelled("module_not_authorized"))).cancel(a,command,id,seen,REASON,now);}
    catch(NursingDb.Refused e){throw new NotCancelled(e.code());}
   }
  });
 }
 private static boolean awaited(String state){return "RESULT_AWAITED".equals(state);}

 private abstract static class Kind implements StayWork {
  private final String kind,cancel;private final Set<String> read;
  Kind(String kind,Set<String> read,String cancel){this.kind=kind;this.read=read;this.cancel=cancel;}
  @Override public final String kind(){return kind;}
  @Override public final boolean mayRead(TrustedAccessContext a){return read.stream().anyMatch(a.capabilities()::contains);}
  @Override public final boolean mayCancel(TrustedAccessContext a){return a.capabilities().contains(cancel);}
 }
 private interface Read<T>{Optional<T> of(Connection c)throws SQLException;}
 private static <T> T read(Scoped scoped,TrustedAccessContext a,Read<T> read){
  try(Connection c=scoped.apply(a).open()){
   try{return read.of(c).orElseThrow(()->new StayWork.NotCancelled("not_found"));}finally{c.rollback();}
  }catch(SQLException e){throw new StayWork.NotCancelled("unavailable");}
 }
}
