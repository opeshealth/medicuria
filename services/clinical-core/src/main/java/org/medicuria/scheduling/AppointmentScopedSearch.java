package org.medicuria.scheduling;
import org.medicuria.security.TrustedAccessContext;import java.util.*;
/**
 * Privacy-safe in-memory projection reference; never return counts of inaccessible patients.
 * Reference code: nothing in the running service calls it. Appointments are served by the scheduling service (M02).
 */
public final class AppointmentScopedSearch {
 public record Page(List<AppointmentAggregate> items,boolean hasMore){public Page{items=List.copyOf(items);}}
 /** One page of the caller's own appointments by start time. Without appointment:read the page is empty and says nothing more. */
 public Page page(TrustedAccessContext ctx,Collection<AppointmentAggregate> rows,int offset,int limit){
  if(offset<0||limit<1||limit>100)throw new IllegalArgumentException("invalid page bounds");
  if(ctx==null||!ctx.capabilities().contains("appointment:read")||rows==null)return new Page(List.of(),false);
  var authorized=rows.stream().filter(r->r!=null&&new AppointmentAccessPolicy().permits(ctx,r,AppointmentAccessPolicy.Action.READ))
   .sorted(Comparator.comparing((AppointmentAggregate r)->r.window().start()).thenComparing(AppointmentAggregate::id)).toList();
  if(offset>=authorized.size())return new Page(List.of(),false);
  int end=(int)Math.min((long)authorized.size(),(long)offset+limit);
  return new Page(authorized.subList(offset,end),end<authorized.size());
 }
}
