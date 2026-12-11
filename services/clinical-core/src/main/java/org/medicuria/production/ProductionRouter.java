package org.medicuria.production;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import java.io.IOException;
import java.net.URI;
import java.util.*;
import java.util.function.Predicate;
import org.medicuria.http.ClinicalResponse;

/**
 * Exact-route dispatch. Each handler's own route pattern decides whether it owns a path; there is no prefix fall-through, and anything unclaimed is a 404.
 * Dispatch is first-match, so two routes that claim the same path would silently shadow one another. The route predicates are opaque, so the router is built with
 * declared probe paths and refuses to exist when a route name repeats or any probe has more than one owner (gap register B17).
 */
final class ProductionRouter implements HttpHandler {
 record Route(String name,Predicate<URI> owns,HttpHandler handler){}
 private final List<Route> routes;
 ProductionRouter(List<Route> routes){this(routes,List.of());}
 /** @param probes representative request paths, one or more per mounted route; each may be claimed by at most one route. */
 ProductionRouter(List<Route> routes,List<String> probes){
  this.routes=List.copyOf(routes);
  Set<String> names=new HashSet<>();
  for(Route r:this.routes)if(!names.add(r.name()))throw new IllegalStateException("duplicate_route:"+r.name());
  for(String probe:probes){
   List<String> owners=owners(URI.create(probe));
   if(owners.size()>1)throw new IllegalStateException("ambiguous_route:"+probe+" claimed by "+owners);
  }
 }

 List<String> owners(URI uri){return routes.stream().filter(r->r.owns().test(uri)).map(Route::name).toList();}

 @Override public void handle(HttpExchange x)throws IOException{
  URI uri=x.getRequestURI();
  for(Route r:routes)if(r.owns().test(uri)){r.handler().handle(x);return;}
  ClinicalResponse.send(x,404,ClinicalResponse.problem(404,"not_found"));
 }
}
