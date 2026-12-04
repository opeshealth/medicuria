# Database and endpoint failover qualification

The existing Medicuria architecture requires a single writable owner, positive fencing and external-effect reconciliation. A network timeout is not proof that the former primary is stopped. SEDM failover execution must remain denied until the site's approved provider can prove fencing and the independent approver accepts the exact promotion plan.

## Candidate topologies

Profile B uses two workload-capable nodes and three coordination votes, including a coordination node independent of the workload nodes. Three votes provide quorum but do not add a third database copy. A single third witness is not a substitute for redundant power/network paths or safe fencing.

Profile C uses at least three application, database, coordination and control-plane nodes. Independent fault-domain placement, endpoint redundancy, identity/KMS replication and backups still require qualification.

## Policy decisions required before enablement

| Decision | Required evidence |
|---|---|
| Synchronous policy | Standby acknowledgement count, permitted write blocking, tested durability and workload latency |
| Asynchronous policy | Explicit accepted data-loss bound, current durable replay LSN and independently measured lag |
| Coordination provider | Pinned compatible etcd/Patroni versions, mutual TLS, quorum members and documented outage behavior |
| Fencing provider | Authenticated read-back of power/storage/network fence, bounded evidence age and independent execution record |
| Routing provider | Qualified redundant endpoint routing, rejected former-primary routes and application reconnection tests |
| Maintenance | Approved drain order, disruption budgets, lag thresholds and verified backup |

## Controlled failover sequence

1. Freeze the operation's target cluster, primary identity, candidate identity, policy version and command fingerprint.
2. Collect the last durable replication position, current quorum and candidate health using authenticated read-only provider calls.
3. Refuse when the evidence is missing, stale, contradictory or exceeds the accepted lag/data-loss policy.
4. Obtain an independent approval bound to the exact evidence and selected candidate.
5. Fence the old primary through the approved out-of-band provider. Verify the fence independently. Stop if verification fails.
6. Invoke only the selected provider's allow-listed promotion operation. Reconcile outcome by operation identifier if the response is lost.
7. Verify one writable primary, correct timeline, acknowledged transaction preservation and updated routing.
8. Reconnect applications, then run the synthetic critical workflows while observing outbox age, audit capture and error rates.
9. Record measured RPO/RTO, first successful workflow time, durable LSN, timings, deviations and approver.

Do not automatically fail back when a former primary returns. Rebuild it as a replica from the approved new primary, verify timeline consistency and schedule a separately approved switchover.

## Failure qualification matrix

Test primary power loss, PostgreSQL process death, a running primary isolated from quorum, standby loss, coordination-member loss, storage loss, endpoint failure, OIDC outage, KMS outage and maintenance drain. Repeatedly query both former and new endpoints for writable authority. Prove that a stale replica is refused and that a failed fencing action prevents promotion. Record actual data-loss and outage windows. No zero-data-loss or zero-downtime claim follows from the topology file.

## Automatic failover in the synthetic stack (4 December 2026)

The owner's direction is that a hospital must not depend on a person being present for the platform to come back. The synthetic stack therefore
carries an opt-in automatic failover set (`deploy/synthetic/compose.ha.yaml`, `MEDICURIA_SYNTHETIC_FAILOVER=1`): two PostgreSQL nodes run by Patroni
with synchronous replication, one etcd witness, and an HAProxy router that follows the leader. A stopped leader is replaced by the standby without an
approval step; a returning former leader rejoins as the standby and is never given writes back automatically.

This proves the mechanism on one machine with synthetic data. It is not the qualification this document requires for a site: one witness is not a
quorum, both nodes share one host and one disk, there is no out-of-band fence, and the failure matrix above has not been run. A site that wants
unattended failover still needs two database servers, three witnesses on separate machines, and its own measured RPO and RTO; the approval step in
the controlled sequence above then becomes a site policy choice, recorded with that evidence.
