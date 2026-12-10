package org.medicuria.production;

import com.sun.net.httpserver.HttpHandler;
import java.util.List;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

/** Gap register B17: first-match dispatch must not hide a second claimant. Runs without a database. */
final class ProductionRouterAmbiguityTest {
 private static final HttpHandler NONE=x->{};
 private static ProductionRouter.Route route(String name,String prefix){return new ProductionRouter.Route(name,u->u.getRawPath().startsWith(prefix),NONE);}

 @Test void refusesTwoRoutesThatClaimTheSameProbe(){
  var e=assertThrows(IllegalStateException.class,()->new ProductionRouter(List.of(route("a","/api/v1/x/"),route("b","/api/v1/x/y")),List.of("/api/v1/x/y/z")));
  assertTrue(e.getMessage().startsWith("ambiguous_route:/api/v1/x/y/z"),e.getMessage());
 }
 @Test void refusesARepeatedRouteName(){
  assertEquals("duplicate_route:a",assertThrows(IllegalStateException.class,()->new ProductionRouter(List.of(route("a","/p/"),route("a","/q/")),List.of())).getMessage());
 }
 @Test void acceptsDisjointRoutesAndUnclaimedProbes(){
  var router=new ProductionRouter(List.of(route("a","/p/"),route("b","/q/")),List.of("/p/1","/q/1","/nobody"));
  assertEquals(List.of("a"),router.owners(java.net.URI.create("/p/1")));
 }
}
