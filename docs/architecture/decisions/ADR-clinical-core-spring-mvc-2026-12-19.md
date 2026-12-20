# ADR: Spring MVC beside the legacy servlet in clinical-core

- Date: 2026-12-19
- Status: accepted
- Builds on: [ADR-backend-shape-2026-12-13](ADR-backend-shape-2026-12-13.md), `docs/engineering/clinical-core-spring-boot-migration.md`

## Context

clinical-core runs on Spring Boot, but every request still goes through one servlet, `LegacyHandlerServlet` on `/*`, which wraps the router of
`com.sun.net.httpserver.HttpHandler` objects built by `ProductionCompositionRoot` and `SyntheticTestCompositionRoot`. Spring MVC was switched off.
`tools/check_backend_runtimes.py` freezes today's `com.sun.net.httpserver` use in `registers/backend-runtimes-baseline.json`; the list only shrinks.
Nineteen endpoint classes written after the baseline used that API and failed the check.

## Decision

1. A Spring MVC `DispatcherServlet` (`org.medicuria.boot.ClinicalMvc`) runs beside the legacy servlet. It has **no URL mapping**: the legacy servlet keeps
   `/*`, computes the raw request target exactly as before, and hands a request to the dispatcher only when the raw path is owned by a ported endpoint
   (`ClinicalMvc.Ported.owns`, built from each endpoint's `owns(rawPath)`, which is the predicate its legacy route used). Every other path stays on the
   legacy router, unchanged.
2. Ported endpoints are `@Controller` classes with `@RequestMapping` paths. They read the request through `org.medicuria.http.ClinicalExchange` (servlet
   request and response, no `com.sun` types) and answer through `ClinicalResponse.send(ClinicalExchange, …)` and `BearerAdmission.admit(ClinicalExchange.Headers, …)`.
3. Behaviour is kept byte for byte: same raw path and query, same header lookup, same response headers (names, case and order) and body, same 400 for a bad
   request target, same dropped connection when an endpoint fails before answering. The endpoints keep their own 404/405/413 order, bearer admission,
   scoped connections and transactions (audit and outbox in the same transaction), and idempotency.
4. MVC adds nothing of its own: no Spring error page or error body (one `HandlerExceptionResolver`: an unmapped handed-over path gets the router's 404
   problem, anything else drops the connection), no CORS pre-flight answer (endpoints refuse `Origin` themselves), no filters, no message converters used.
   HttpServlet's own HEAD/OPTIONS/TRACE answers are bypassed so every method reaches the endpoint.
5. Start-up refuses unless exactly two servlets exist (`legacyHandlerServlet`, `clinicalMvcServlet`), the dispatcher has no mapping, and no filter is added.
6. Future ports move paths one by one: convert the class, add its `owns` to `Ported`, remove its route from both composition roots, and remove its baseline
   entry in the same change.

## First ported endpoints (2026-12-19)

Portal consent events, death confirmations, incidents, consultation summary, order search, maternity, the emergency case events / patient calls /
pre-alerts / resuscitation / shift handover endpoints, and the ward-list family (ward-list settings, task rules, fluid balance, stay details, transfer
details, discharge plan, observation settings, register counts).

## Consequences

- The 19 classes leave the `jdk-http-server` list without growing the baseline.
- Two dispatch layers exist until the last legacy route is ported; the legacy servlet's ported-path predicate is the single place that decides which one
  answers.
- Spring MVC auto-configuration stays excluded; the dispatcher is built explicitly so no default (error pages, converters on responses, CORS) changes an answer.
