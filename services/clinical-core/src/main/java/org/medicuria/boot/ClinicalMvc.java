package org.medicuria.boot;

import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.Predicate;
import org.medicuria.http.ClinicalExchange;
import org.medicuria.http.ClinicalResponse;
import org.springframework.core.Ordered;
import org.springframework.web.context.WebApplicationContext;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.servlet.DispatcherServlet;
import org.springframework.web.servlet.HandlerExceptionResolver;
import org.springframework.web.servlet.HandlerExecutionChain;
import org.springframework.web.servlet.ModelAndView;
import org.springframework.web.servlet.NoHandlerFoundException;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

/**
 * Spring MVC beside the legacy servlet (ADR-clinical-core-spring-mvc-2026-12-19). MVC answers only the paths of the endpoints that were ported to
 * controllers; {@link LegacyHandlerServlet} keeps every other path and hands a ported one to the dispatcher. Nothing here adds a header, an error body or a
 * filter: a ported endpoint answers exactly as it did behind the legacy router.
 */
public final class ClinicalMvc {
 private ClinicalMvc(){}
 /** Servlet name of the dispatcher. It has no URL mapping of its own: requests reach it only through the legacy servlet. */
 public static final String SERVLET_NAME="clinicalMvcServlet";

 /**
  * The endpoints served by Spring MVC.
  *
  * @param owns true for a raw request path that a ported endpoint owns; the same predicate the legacy router used to choose that endpoint
  * @param controllers the ported endpoint objects, each annotated {@code @Controller} with its {@code @RequestMapping} paths; assembled before Spring starts
  * @param responseHeaders headers added to every MVC answer (the synthetic deployment's marking); empty in production
  */
 public record Ported(Predicate<String> owns,List<Object> controllers,Map<String,String> responseHeaders){
  public Ported{Objects.requireNonNull(owns);controllers=List.copyOf(controllers);responseHeaders=Map.copyOf(responseHeaders);}
  public static Ported none(){return new Ported(p->false,List.of(),Map.of());}
 }

 /**
  * Every method goes to the handler mapping, as the legacy servlet gives every method to its router: no answer of HttpServlet's own for HEAD, OPTIONS or TRACE.
  */
 static final class Dispatcher extends DispatcherServlet {
  private static final long serialVersionUID=1L;
  private final transient Map<String,String> responseHeaders;
  Dispatcher(WebApplicationContext context,Map<String,String> responseHeaders){
   super(context);
   this.responseHeaders=responseHeaders;
   setPublishEvents(false);
   setDetectAllHandlerMappings(true);
   setDetectAllHandlerExceptionResolvers(true);
  }
  @Override protected void service(HttpServletRequest request,HttpServletResponse response)throws ServletException,IOException{
   if(!responseHeaders.isEmpty())request.setAttribute(ClinicalExchange.EXTRA_HEADERS,responseHeaders);
   processRequest(request,response);
  }
 }

 /**
  * Request mappings of the ported controllers. CORS is not handled here: the endpoints refuse an Origin header themselves, so a pre-flight request must reach
  * them unchanged instead of being answered by Spring's pre-flight handler.
  */
 static final class Mappings extends RequestMappingHandlerMapping {
  Mappings(){setOrder(0);}
  @Override protected HandlerExecutionChain getCorsHandlerExecutionChain(HttpServletRequest request,HandlerExecutionChain chain,CorsConfiguration config){return chain;}
 }

 /**
  * The only exception resolver, so Spring's defaults (which answer with the container's error page) are never installed. A path the legacy servlet handed
  * over that no mapping claims gets the same 404 problem the legacy router gave; anything else loses the connection, as an unanswered legacy request does.
  */
 static final class Errors implements HandlerExceptionResolver,Ordered {
  /** An unknown path answers 404. Any other error that escaped a handler drops the connection without an answer: no detail of the failure reaches the caller. */
  @Override public int getOrder(){return Ordered.HIGHEST_PRECEDENCE;}
  @Override public ModelAndView resolveException(HttpServletRequest request,HttpServletResponse response,Object handler,Exception failure){
   try{
    if(failure instanceof NoHandlerFoundException&&!response.isCommitted()){
     ClinicalExchange.serve(request,response,x->ClinicalResponse.send(x,404,ClinicalResponse.problem(404,"not_found")));
    }else if(request.getAttribute(ClinicalExchange.CONNECTION) instanceof ClinicalExchange.Connection connection){
     connection.drop();
    }
   }catch(IOException ignored){/* the connection is gone */}
   return new ModelAndView();
  }
 }
}
