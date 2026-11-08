# M25 vehicle position telemetry (additive)

Engineering evidence only; not hospital, clinical or provider acceptance. No live GPS/telematics provider is connected.

## Added
* `V017__m25_vehicle_positions.sql`: append-only `vehicle_positions` (FORCE RLS, restricted-role scoped policy, immutability trigger even for the owner, unique `(cell, facility, provider, eventId)`).
* `TransportTrackingService.applyPosition`: accepts a fix only after the caller has verified the provider HMAC over the raw body for exactly that cell/facility; the vehicle must be an M25 VEHICLE of that facility; coordinates, accuracy, speed, heading and timestamp (not future beyond 2 min, not older than 24 h) are validated; replays are idempotent, a different body under the same event id is a conflict, concurrent duplicates store one row.
* `TransportTrackingApi`: `POST /api/v1/operations/provider-callbacks/M25/{provider}/{cell}/{facility}` (HMAC only, uniform 401, same `ProviderSignature` contract and `callback-keys` as M37) and `GET /api/v1/operations/connectors/M25/vehicles/positions` (JWT + current workforce grant + `m25:read`) returning the latest fix per vehicle with an explicit freshness (`CURRENT`, `STALE`, `NO_FIX`) and whether the vehicle is on an active trip.
* A fix never changes a trip or vehicle state. An old fix is never shown as current. A vehicle without a fix is `NO_FIX`, never a guessed position.

## Tests (local, PostgreSQL 18.6, Java 25, restricted runtime role)
`TransportTrackingPgTest` 5/5; whole operations-core suite 117/117; FORCE-RLS table count 41 (CI check updated from 40).

## Not done
* No vendor mapping for a specific GPS provider (the contract is the generic signed JSON); needs provider credentials and a sandbox.
* No dispatch-board map or screen change (the read endpoint exists; the M25 screens still use the generic workbench).
* Patient consent / receiving handover specifics for ambulance transfers and geofencing need a clinical-operations policy decision.
