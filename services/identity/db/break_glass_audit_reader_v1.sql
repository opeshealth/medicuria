-- MEDICURIA M33 -- read-only reader for the break-glass hash-chained audit (break_glass_audit).
-- ADDITIVE; requires break_glass_v1.sql. No table changes, no new writable surface.
-- read_break_glass_audit() recomputes every entry hash of the caller's CELL chain in the database
-- (same formula as bg_append_audit), checks prev_hash linkage and seq continuity, and returns the
-- newest entries of the caller's FACILITY only. Scope: medicuria.cell/medicuria.facility GUCs must
-- match the parameters (bg_assert_scope) and FORCE RLS still applies. Authority: active, unexpired
-- bg_authorities.can_review for the reader (fail closed). Redaction: actor/by ids are returned only as
-- 8-character prefixes; the audit table holds no reason/resource text, and none is returned.
BEGIN;
CREATE OR REPLACE FUNCTION medicuria_identity.read_break_glass_audit(p_cell uuid,p_fac uuid,p_reader uuid,p_limit integer DEFAULT 100)
RETURNS TABLE(seq bigint,kind text,grant_id uuid,actor_ref text,by_ref text,occurred_at timestamptz,
 prev_hash text,entry_hash text,link_ok boolean,hash_ok boolean,chain_ok boolean,first_bad_seq bigint,chain_length bigint)
LANGUAGE plpgsql STABLE AS $$
BEGIN
 PERFORM medicuria_identity.bg_assert_scope(p_cell,p_fac);
 PERFORM medicuria_identity.bg_assert_authority(p_cell,p_fac,p_reader,'REVIEW');
 IF p_limit IS NULL OR p_limit<1 OR p_limit>500 THEN RAISE EXCEPTION 'INVALID_LIMIT' USING ERRCODE='22023'; END IF;
 RETURN QUERY
 WITH c AS (
  SELECT a.seq AS s,a.kind AS k,a.grant_id AS g,a.facility_id AS f,a.actor_id AS ac,a.by_id AS b,a.occurred_at AS o,
   a.prev_hash AS ph,a.entry_hash AS eh,
   (a.prev_hash::text = COALESCE(lag(a.entry_hash::text) OVER w, repeat('0',64))
     AND a.seq = COALESCE(lag(a.seq) OVER w, 0)+1) AS lk,
   (a.entry_hash::text = encode(sha256(convert_to(concat_ws('|',a.prev_hash,a.cell_id,a.seq,a.kind,COALESCE(a.grant_id::text,''),
      a.facility_id,a.actor_id,a.by_id,extract(epoch FROM a.occurred_at)::text),'UTF8')),'hex')) AS hk
  FROM medicuria_identity.break_glass_audit a WHERE a.cell_id=p_cell
  WINDOW w AS (ORDER BY a.seq)),
 t AS (SELECT bool_and(lk AND hk) AS ok, min(s) FILTER (WHERE NOT (lk AND hk)) AS bad, count(*) AS n FROM c)
 SELECT c.s,c.k::text,c.g,left(c.ac::text,8),left(c.b::text,8),c.o,c.ph::text,c.eh::text,c.lk,c.hk,
  COALESCE(t.ok,true),t.bad,t.n
 FROM c CROSS JOIN t WHERE c.f=p_fac ORDER BY c.s DESC LIMIT p_limit;
END $$;
REVOKE ALL ON FUNCTION medicuria_identity.read_break_glass_audit(uuid,uuid,uuid,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_identity.read_break_glass_audit(uuid,uuid,uuid,integer) TO medicuria_identity_break_glass_runtime;
ALTER FUNCTION medicuria_identity.read_break_glass_audit(uuid,uuid,uuid,integer) SECURITY DEFINER SET search_path=pg_catalog,medicuria_identity;
COMMIT;
