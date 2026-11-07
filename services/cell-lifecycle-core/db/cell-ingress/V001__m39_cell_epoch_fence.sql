-- M39 cell-local request fence: apply only through the independently authorized
-- hospital-cell migration runner (not M39 control-plane primary database).
-- The runtime writer has SELECT-only fence access and INSERT-only replay access.
-- An authenticated M39 epoch-update worker holds a conflicting row UPDATE lock
-- during a switch. Clinical commands hold FOR SHARE until commit.
CREATE TABLE IF NOT EXISTS public.m39_cell_route_fence (
 route_key VARCHAR(120) PRIMARY KEY,
 cell_id UUID NOT NULL,
 facility_id UUID NOT NULL,
 placement_epoch BIGINT NOT NULL CHECK (placement_epoch > 0),
 directory_version BIGINT NOT NULL CHECK (directory_version > 0),
 state VARCHAR(12) NOT NULL CHECK (state IN ('ACTIVE','FENCED')),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
 CHECK (route_key ~ '^[a-z0-9][a-z0-9.-]{2,119}$')
);
CREATE UNIQUE INDEX IF NOT EXISTS m39_cell_route_fence_identity
 ON public.m39_cell_route_fence(cell_id,facility_id,route_key);

CREATE TABLE IF NOT EXISTS public.m39_cell_proof_replay (
 cell_id UUID NOT NULL,
 nonce VARCHAR(22) NOT NULL CHECK (nonce ~ '^[A-Za-z0-9_-]{22}$'),
 expires_at TIMESTAMPTZ NOT NULL,
 PRIMARY KEY (cell_id,nonce)
);
CREATE INDEX IF NOT EXISTS m39_cell_proof_replay_expires
 ON public.m39_cell_proof_replay(expires_at);

-- Operational authorization must be explicit; never permit untrusted PUBLIC.
REVOKE ALL ON public.m39_cell_route_fence FROM PUBLIC;
REVOKE ALL ON public.m39_cell_proof_replay FROM PUBLIC;

-- Separate, least-privilege deployment roles MUST be provisioned independently:
-- CLINICAL RUNTIME: SELECT m39_cell_route_fence; INSERT m39_cell_proof_replay
-- CELL EPOCH WORKER: SELECT/UPDATE m39_cell_route_fence, not clinical data
-- REPLAY GC WORKER: DELETE m39_cell_proof_replay for entries expired beyond skew
-- The runtime MUST NOT have UPDATE/DELETE fence or replay privileges.
--
-- Local cell route fencing applies to the exact authenticated cell/facility
-- placement and never substitutes for existing patient/encounter FORCE RLS.
-- A staging switch MUST set FENCED under UPDATE, wait for the existing
-- FOR SHARE command locks to drain, and only then advance placement epoch.
