# M36-S05 Run authorized diagnostic

UI/UX Master v1.1 line 1041 requires the operator action "Run authorized diagnostic". M36 stays closed behind the Issue #71 gate in the
browser proxy and in the service. This is engineering behaviour, not clinical or device acceptance.

## Sequence

1. The gateway (or its integrator) proposes its Ed25519 **public** key: `POST /api/v1/operations/M36/gateways/{id}/keys` (`m36:gateway`).
   A different person approves it: `POST /gateway-keys/{id}/decision` (`m36:policy_decide`). No key ships with the platform.
2. An operator holding `m36:diagnose` requests a diagnostic: `POST /gateways/{id}/diagnostics`. The state is `REQUESTED`.
   Without an approved key the request is refused (`gateway_key_required`). One request can be open per gateway.
3. The gateway polls `POST /gateways/{id}/diagnostics/claim` (`m36:gateway`). An empty object means nothing is waiting. Otherwise it receives
   `diagnostic_id`, `challenge` and `expires_at`, and the state becomes `PICKED_UP`. Polling again returns the same open request.
4. The gateway returns the result through the existing report route, `POST /gateways/{id}/reports`, adding `diagnosticId`, `keyId` and
   `signature`. Status `OK` or `DEGRADED` closes the request as `OBSERVED`; `ERROR` closes it as `FAILED`.
5. An unanswered request becomes `TIMED_OUT` at `expires_at` (default 300 seconds, `medicuria.ops.m36.diagnostic-timeout-seconds`, 1 to 3600).
   Reads show the timeout at once. The stored change, with its audit and outbox rows, is written at the next request, poll or result for that gateway.

Pickup and report remain outside the browser allowlist. The person who requested a diagnostic can never act as its gateway.

## Signature

Ed25519 (RFC 8032). Public key: X.509 SubjectPublicKeyInfo in base64 (RFC 8410). Signature: 64 bytes in base64. The signed text is UTF-8, one
value per line separated by a single line feed, no trailing line feed, `-` for an absent value:

```
m36-diagnostic-result-v1
<cell id>
<facility id>
<gateway id>
<diagnosticId>
<challenge>
<statusCode>
<queueDepth>
<retryCount>
<lastDeliveryAt in epoch milliseconds>
<clockDriftSeconds>
<firmwareRef>
<errorCode>
```

Identifiers are lower-case UUIDs. `lastDeliveryAt` may not be more precise than a millisecond. The verified signature and key id are stored
with the report. Retiring a key stops further results signed by it.

## Replay

A repeated command returns the first outcome. The same signed result sent under a new command returns the stored report. A different result
for a closed request is refused (`diagnostic_closed`), and a late one is refused (`diagnostic_expired`). An ordinary heartbeat report carries
no diagnostic fields and never answers a request.

## Not proven here

No physical gateway, vendor firmware or protocol has been exercised. Tests use key pairs generated inside the test.
