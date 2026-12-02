package org.medicuria.production;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import java.io.IOException;
import java.net.URI;
import java.util.*;
import java.util.function.Predicate;
import org.medicuria.http.ClinicalResponse;

/** Exact-route dispatch. Each handler's own route pattern decides whether it owns a path; there is no prefix fall-through, and anything unclaimed is a 404. */
final class ProductionRouter implements HttpHandler {
 record Route(String name,Predicate<URI> owns,HttpHandler handler){}
 private final List<Route> routes;
 ProductionRouter(List<Route> routes){this.routes=List.copyOf(routes);}

 List<String> owners(URI uri){return routes.stream().filter(r->r.owns().test(uri)).map(Route::name).toList();}

 @Override public void handle(HttpExchange x)throws IOException{
  URI uri=x.getRequestURI();
  for(Route r:routes)if(r.owns().test(uri)){r.handler().handle(x);return;}
  ClinicalResponse.send(x,404,ClinicalResponse.problem(404,"not_found"));
 }
}
