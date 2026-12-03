# Commission the M10 published roster reader

The clinical process uses the M24 published roster to check an employee's shift before certain nursing actions. The reader is implemented in [PR #479](https://github.com/Opesware-Technologies/medicuria/pull/479). Install an image containing that change before commissioning this integration. The nursing module's independent clinical authorization is governed by the existing `gatedModules.M10` setting.

## Site values

Keep credential values in the site's external secret store. Enable the existing `services.hr-payroll-core` workload with its site-approved HR ingress hostname, image digest, resource audience and governed minimum-rest-hours setting. Configure `oidc.issuer` and the existing workload trust store. Use the HTTPS ingress on port 443. The chart routes this host to HR on port 8103 through the existing edge network policy. The hospital controls the edge certificate, DNS, TLS custody and protection of the internal ingress-to-service hop.

`nursingRoster.enabled` defaults to false. Set it to true to commission the connection. Supply `nursingRoster.serviceActorId` as the UUID of the dedicated HR reader and `nursingRoster.facilityIds` as the canonical lowercase facility UUIDs in this cell. Optional `nursingRoster.refreshSeconds` controls external-secret refresh and defaults to 30 seconds. Commissioning this connection leaves the nursing authorization gate under its existing separate control.

| Clinical environment input | Source |
| --- | --- |
| `MEDICURIA_M10_ROSTER_ORIGIN` | HTTPS origin from `services.hr-payroll-core.host` |
| `MEDICURIA_M10_ROSTER_ISSUER` | The same `oidc.issuer` used by HR |
| `MEDICURIA_M10_ROSTER_AUDIENCE` | The same `services.hr-payroll-core.oidcAudience` used by HR |
| `MEDICURIA_M10_ROSTER_SERVICE_ACTOR_ID` | `nursingRoster.serviceActorId` |
| `MEDICURIA_M10_ROSTER_TOKEN_DIR` | `/run/medicuria/m10-roster` |

## Rotate and withdraw a facility credential

1. The approved site credential provider issues a short-lived HR service JWT for the configured reader, hospital cell and facility. Its single permission is `m24:shift_authority_read`. M24 limits the remaining grant lifetime to 900 seconds. M10 also checks token expiry, clinical tenant, scope and audience. HR verifies the signature.
2. Store the raw JWT under `<secretStore.pathPrefix>/clinical-core/m10-roster/<facility UUID>/token`. Limit the external provider's access to those paths. A separate ExternalSecret per facility refreshes a Kubernetes Secret containing that facility's token. Only clinical-core projects these files, mounted read-only as `<facility UUID>.jwt` with mode 0440. The rest of clinical-core can start while a facility token is missing.
3. Rotate before expiry with enough overlap for the issuer's process, ESO refresh and kubelet projection delay. Test a successful nursing workflow after a rotation. A valid clinical session, approved HR-to-P03 staff link and published shift must all be present.
4. To withdraw the reader for a facility, revoke it at the approved issuer and remove that facility's remote secret. Verify the site's external-store provider supports ESO deletion and observe the removal of the projected file. M10 reopens the file for every shift-bound lookup. HR validates signed JWTs locally, so measure withdrawal latency at the site and account for expiry of a previously issued JWT.

Kubernetes projects Secret updates eventually. Mounting the directory allows updates to reach the running process. The external store, operator, namespace RBAC, encryption at rest and actual propagation time require verification at the site. [Kubernetes Secret volumes](https://kubernetes.io/docs/concepts/configuration/secret/) and [External Secrets Operator lifecycle](https://external-secrets.io/latest/guides/ownership-deletion-policy/).

## Engineering evidence

Run `python deploy/production/tests/sedm_nursing_roster.py --helm <path-to-Helm>` against the shipped chart. The suite checks the default, the edge/HR port, two isolated rotating file mappings and rejected configurations. PR #479 contains a separate executable M10 HTTP to M24 Spring Boot handover test using signed synthetic tokens, HTTPS and PostgreSQL 18.6. Facility authorization, external-store delivery and withdrawal timing must be demonstrated at commissioning.

The chart supports up to 128 distinct facility IDs per release. Its refresh interval is configurable from 1 to 60 seconds. Choose the interval with the site's credential lifetime, rotation lead time and measured projection delays.

To repeat the chart-to-consumer smoke, compile clinical-core on a checkout containing PR #479. Use a local Java 25 Linux image, Python with PyYAML and cryptography, and Docker. The probe renders Helm values, materializes temporary synthetic token files and mounts them read-only at the rendered path. The isolated JVM executes the production M10 reader against a controlled HTTPS peer. It must resolve the correct employee and reject a copied credential for a second facility before contacting the peer.

```sh
python deploy/production/tests/sedm_nursing_roster_consumer.py --helm <helm-executable> --consumer-classes <consumer-checkout>/services/clinical-core/target/classes --jdk-image <local-java25-jdk-image>
```
