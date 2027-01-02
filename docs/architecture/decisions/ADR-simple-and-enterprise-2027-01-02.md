# ADR: One software, installed as Simple or as Enterprise

Status: direction set by the owner on 2 January 2027. **Not started: nothing of it is built.**
Builds on: [the backend shape of 13 December 2026](ADR-backend-shape-2026-12-13.md), which stays in force for how modules are written and checked.

## Context

Medicuria runs today as about 20 services and several workers, each with its own database on one database server. That suits a large hospital. It is heavy for a small one: every Java program holds its own memory and its own database connections, also when nobody is working. The owner wants to keep this form for large hospitals under the name **Medicuria Enterprise**, and wants a lighter and faster form with one database for smaller hospitals.

## Decision

There is **one software and one code base**. The form is chosen when a hospital is installed.

| | Simple | Enterprise |
|---|---|---|
| For | Clinics, health centres, small and medium hospitals | Large, regional and teaching hospitals |
| Programs | A few, with the modules running together | Separate, on one or several servers |
| Databases | One, with a closed schema for each module | Separate, as today |
| Screens, rules, settings, security, reports, contracts | The same | The same |

Not chosen: two copies of the software. Every correction would have to be made twice, and the copies would drift apart.

## Rules that hold in both forms

- A module owns its schema and its tables. Others use its `api` package, its contract or its events. Sharing a database does not open the tables of another module.
- Each module keeps its own restricted database role and row-level security, so the database itself refuses a read across modules.
- Every state change writes its audit record in the same transaction; hand-offs go through the outbox.
- The form is a technical choice of the installation. It never changes what a person may see or do.
- A release is ready only when its tests passed in every form that is offered.

## Order of work

It starts after the repairs of round 7 are on live and the records of the former system are in ([the goal](../../GOAL.md)).

1. Save the present version on GitHub as a tag named Medicuria Enterprise, with what is built, what is proven and what is not.
2. Run the modules together in fewer programs on the present databases. Most of the memory is saved here, not by joining the databases.
3. Join the databases into one, a schema for each module, one module at a time, each with a tested way there and back.
4. Measure memory, start time and page speed before and after, on the demo.
5. Add the choice to the installer, and a tested move from Simple to Enterprise for a hospital that grows.
6. Move the first hospital only after step 4 passed, with a full backup first.

## Consequences

- One product to build, teach and correct; a small hospital needs a smaller server.
- Each release is tested in two forms for as long as both are offered.
- How many people can work at once in either form is not known. It is measured by the load test, not promised.
- The six programs of 13 December stay the plan for which modules belong together.

## Still to settle when the work starts

How many programs Simple has (one, or a few so that sign-in and audit stay apart), and whether Enterprise later groups its services into the six programs too.
