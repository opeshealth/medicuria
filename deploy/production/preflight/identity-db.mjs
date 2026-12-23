/** Check before go-live: each sign-in database account has exactly the rights listed here, no more and no less. */
import { spawnSync } from "node:child_process";
import { IDENTITY_CONNECTION_ATTEST_SQL } from "../../../apps/web/lib/identity-attested-db-query.mjs";
import { IDENTITY_ROLE_PROBE_SQL, verifyIdentitySqlClients } from "../../../apps/web/lib/identity-db-role-verification.mjs";
import { IDENTITY_SCHEMA_POLICY_SQL, verifyIdentitySchemaPolicies } from "../../../apps/web/lib/identity-db-schema-policies.mjs";

const lanes = {
  replay: ["medicuria_oidc_replay_runtime", "medicuria_oidc_replay_login"],
  session: ["medicuria_staff_session_runtime", "medicuria_staff_session_login"],
  audit: ["medicuria_identity_audit_writer", "medicuria_identity_audit_login"],
  roster: ["medicuria_identity_grant_feed_reader"],
};

// Compare effective table and column grants for both principals on the
// relations used by these entry points. Column grants can exist without table grants.
const relations = ["oidc_replay_state", "staff_sessions", "staff_security_audit",
  "workforce_grants", "workforce_grants_feed", "staff_session_registry"];
const expected = {
  replay: { oidc_replay_state: { table: ["DELETE", "INSERT"], read: ["expires_at", "state_key"] } },
  session: { staff_sessions: { table: ["DELETE", "INSERT"], read: ["expires_at", "sealed_record", "session_digest"] } },
  audit: { staff_security_audit: { table: ["INSERT"] } },
  roster: { workforce_grants: { table: ["SELECT"] }, workforce_grants_feed: { table: ["SELECT"] } },
};
const aclQuery = `
  SELECT c.relname AS name, who.principal,
    ARRAY(SELECT p FROM unnest(ARRAY['DELETE','INSERT','MAINTAIN','REFERENCES','SELECT','TRIGGER','TRUNCATE','UPDATE']) p
      WHERE has_table_privilege(who.id,c.oid,p) ORDER BY p COLLATE "C") AS table_grants,
    ARRAY(SELECT a.attname::text || ':' || p
      FROM pg_attribute a CROSS JOIN unnest(ARRAY['INSERT','REFERENCES','SELECT','UPDATE']) p
      WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped
        AND NOT has_table_privilege(who.id,c.oid,p)
        AND has_column_privilege(who.id,c.oid,a.attnum,p)
      ORDER BY a.attname COLLATE "C", p COLLATE "C") AS column_grants,
    EXISTS(SELECT 1 FROM aclexplode(COALESCE(c.relacl,acldefault('r',c.relowner))) acl
      WHERE acl.grantee=0 OR (acl.grantee=who.id AND acl.is_grantable))
      OR EXISTS(SELECT 1 FROM pg_attribute a CROSS JOIN LATERAL aclexplode(a.attacl) acl
        WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped
          AND (acl.grantee=0 OR (acl.grantee=who.id AND acl.is_grantable))) AS unsafe_grant
  FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
  CROSS JOIN (VALUES ('runtime',current_user::regrole::oid),('login',session_user::regrole::oid)) who(principal,id)
  WHERE n.nspname='medicuria_identity' AND c.relname=ANY(ARRAY[` +
  relations.map(name => "'" + name + "'").join(",") + "])";

const transport = `
  SELECT current_setting('server_version_num')='180006'
    AND current_setting('transaction_read_only')='on'
    AND ssl AND version IN ('TLSv1.2','TLSv1.3')
    AND cipher !~* '(NULL|EXPORT|RC4|MD5|3DES|DES)' AS safe,
    NOT pg_is_in_recovery() AS primary,
    json_build_array(current_database(),d.oid,inet_server_addr(),inet_server_port(),extract(epoch FROM pg_postmaster_start_time())) AS backend
  FROM pg_stat_ssl JOIN pg_database d ON d.datname=current_database()
  WHERE pid=pg_backend_pid()`;

const authority = `
  SELECT has_schema_privilege(current_user,'medicuria_identity','USAGE')
    AND NOT has_schema_privilege(current_user,'medicuria_identity','CREATE')
    AND NOT has_schema_privilege(session_user,'medicuria_identity','CREATE')
    AND NOT has_database_privilege(current_user,current_database(),'CREATE')
    AND NOT has_database_privilege(session_user,current_database(),'CREATE')
    AND NOT EXISTS (SELECT 1 FROM pg_auth_members
      WHERE member=session_user::regrole::oid AND admin_option) AS safe`;

const sessionBridge = `
  SELECT count(*)=3 AND bool_and(p.prosecdef AND p.proisstrict AND NOT owner.rolsuper
    AND NOT owner.rolbypassrls AND NOT owner.rolcanlogin AND NOT owner.rolcreaterole
    AND NOT owner.rolcreatedb AND NOT owner.rolreplication AND p.proowner=t.relowner
    AND t.relrowsecurity AND t.relforcerowsecurity
    AND EXISTS(SELECT FROM pg_policy policy WHERE policy.polrelid=t.oid AND policy.polname='m33_session_administration_scope'
      AND NOT policy.polpermissive AND policy.polcmd='r' AND policy.polroles=ARRAY['medicuria_identity_m33_screens_runtime'::regrole::oid])
    AND p.proconfig=ARRAY['search_path=pg_catalog']
    AND has_function_privilege(current_user,p.oid,'EXECUTE')
    AND NOT has_function_privilege(session_user,p.oid,'EXECUTE')
    AND NOT EXISTS(SELECT FROM aclexplode(COALESCE(p.proacl,acldefault('f',p.proowner))) acl
      WHERE acl.grantee=0 OR (acl.grantee<>p.proowner AND (acl.grantee<>current_user::regrole::oid OR acl.is_grantable)))) AS safe
  FROM pg_proc p JOIN pg_roles owner ON owner.oid=p.proowner
  CROSS JOIN pg_class t WHERE t.oid=to_regclass('medicuria_identity.staff_session_registry')
    AND p.oid IN (to_regprocedure('medicuria_identity.m33_register_p03(text,uuid,uuid,uuid,timestamp with time zone)'),
      to_regprocedure('medicuria_identity.m33_active_p03(text,uuid,uuid)'),
      to_regprocedure('medicuria_identity.m33_signout_p03(text,uuid,uuid)'))`;

const rosterMetadata = `
  SELECT t.relrowsecurity AND t.relforcerowsecurity AS forced,
    v.relkind='v' AND v.reloptions @> ARRAY['security_invoker=true'] AS invoker,
    p.polname='m33_cell_scope' AND p.polcmd='*' AND p.polpermissive
      AND p.polroles=ARRAY[0::oid] AS expected_policy,
    pg_get_expr(p.polqual,t.oid) AS scope, pg_get_expr(p.polwithcheck,t.oid) AS write_scope
  FROM pg_class t JOIN pg_policy p ON p.polrelid=t.oid
    CROSS JOIN pg_class v
  WHERE t.oid='medicuria_identity.workforce_grants'::regclass
    AND v.oid='medicuria_identity.workforce_grants_feed'::regclass`;

function rows(sql) {
  return "(SELECT COALESCE(json_agg(q),'[]'::json) FROM (" + sql + ") q)";
}

function snapshot(lane, service, cell) {
  const [role] = lanes[lane];
  const queries = { connection: IDENTITY_CONNECTION_ATTEST_SQL, authority, acl: aclQuery };
  if (lane === "roster") {
    queries.feed = rosterMetadata;
  } else {
    queries.role = IDENTITY_ROLE_PROBE_SQL;
    queries.policies = IDENTITY_SCHEMA_POLICY_SQL;
  }
  if (lane === "session") queries.bridge = sessionBridge;
  const output = Object.entries(queries).map(([key, sql]) => "'" + key + "'," + rows(sql)).join(",\n");
  const roster = lane === "roster" ? `
    SET LOCAL medicuria.cell TO '` + cell + `';
    SELECT permissions,active,shift_from,shift_until,valid_until
      FROM medicuria_identity.workforce_grants_feed
      WHERE false AND cell_id IS NOT NULL AND facility_id IS NOT NULL AND actor_id IS NOT NULL;` : "";
  const sql = `BEGIN READ ONLY;
    SET LOCAL search_path = pg_catalog;
    SET LOCAL statement_timeout = '5s';
    SET LOCAL lock_timeout = '1s';
    SET LOCAL idle_in_transaction_session_timeout = '7s';
    SELECT ` + rows(transport) + ";\nSET LOCAL ROLE " + role + ";" + roster + "\nSELECT json_build_object(" + output + ");\nROLLBACK;\n";
  const result = spawnSync("psql", ["-X", "-qAtw", "-v", "ON_ERROR_STOP=1", "-d",
    "service=" + service + " sslmode=verify-full gssencmode=disable connect_timeout=5 options='-c default_transaction_read_only=on -c search_path=pg_catalog'"],
    { input: sql, encoding: "utf8", timeout: 12000, maxBuffer: 131072, windowsHide: true });
  if (result.error || result.status !== 0) throw new Error();
  // pg_stat_ssl exposes this backend to its login. Read it before SET ROLE within the same transaction.
  const firstLine = result.stdout.indexOf("\n");
  const link = JSON.parse(result.stdout.slice(0, firstLine));
  const grants = JSON.parse(result.stdout.slice(firstLine + 1));
  return { transport: link, ...grants };
}

function restricted(lane, r) {
  if (!r || r.role_name !== lanes[lane][0] || r.row_security !== "on") return false;
  if (lanes[lane][1] && r.login_name !== lanes[lane][1]) return false;
  if (r.login_name === r.role_name) return false;
  const required = ["login_can_login", "login_has_expected_membership", "login_can_set_role"];
  const forbidden = ["superuser", "bypass_rls", "create_role", "create_db", "runtime_can_login",
    "runtime_replication", "cross_role_member", "login_replication", "login_superuser",
    "login_bypass_rls", "login_create_role", "login_create_db", "login_has_extra_membership", "login_inherit_role"];
  if (lane !== "roster") forbidden.push("runtime_inherit", "login_inherit");
  return required.every(k => r[k] === true) && forbidden.every(k => r[k] === false);
}

function correctGrants(lane, entries) {
  if (entries.length !== relations.length * 2) return false;
  return entries.every(row => {
    const grants = row.principal === "runtime" ? expected[lane][row.name] : undefined;
    const read = (grants?.read ?? []).map(name => name + ":SELECT");
    return !row.unsafe_grant && JSON.stringify(row.table_grants) === JSON.stringify(grants?.table ?? [])
      && JSON.stringify(row.column_grants) === JSON.stringify(read);
  });
}

function protectedFeed(feed) {
  const [policy] = feed;
  const predicate = "(cell_id=(NULLIF(current_setting('medicuria.cell'::text,true),''::text))::uuid)";
  const matches = s => typeof s === "string" && s.replace(/\s+/g, "") === predicate;
  return feed.length === 1 && policy.forced && policy.invoker && policy.expected_policy
    && matches(policy.scope) && matches(policy.write_scope);
}

function captured(sql, rows) {
  return { async query(request) {
    if (request !== sql) throw new Error();
    return { rowCount: rows.length, rows };
  } };
}

async function preflight(args) {
  const evidence = { schemaVersion: 1, check: "identity_database_commissioning", observedAt: new Date().toISOString(),
    checks: {}, ok: false };
  const services = args.slice(0, 4);
  const cell = args[4];
  if (args.length !== 5 || services.some(s => !/^[a-z][a-z0-9_-]{0,62}$/.test(s))
    || new Set(services).size !== 4 || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(cell)) {
    evidence.checks.configuration = "invalid_arguments";
    return evidence;
  }
  const clients = {};
  const backends = new Set();
  for (const [index, lane] of Object.keys(lanes).entries()) {
    const findings = [];
    evidence.checks[lane] = findings;
    try {
      const data = snapshot(lane, services[index], cell);
      const [connection] = data.connection;
      const [link] = data.transport;
      if (data.transport.length !== 1 || link?.safe !== true) findings.push("database_version_or_transport");
      if (link?.primary !== true) findings.push("primary_required");
      if (link?.backend) backends.add(JSON.stringify(link.backend));
      if (data.connection.length !== 1 || !restricted(lane, connection) || data.authority[0]?.safe !== true) {
        findings.push("principal_or_membership");
      }
      if (!correctGrants(lane, data.acl)) findings.push("relation_grants");
      if (lane === "session" && data.bridge[0]?.safe !== true) findings.push("session_registry_functions");
      if (lane === "roster") {
        if (!protectedFeed(data.feed)) findings.push("feed_policy");
      } else {
        clients[lane + "Sql"] = captured(IDENTITY_ROLE_PROBE_SQL, data.role);
        try { await verifyIdentitySchemaPolicies(captured(IDENTITY_SCHEMA_POLICY_SQL, data.policies)); }
        catch { findings.push("web_policies"); }
      }
    } catch { findings.push("connection_role_or_query_unavailable"); }
    if (!findings.length) findings.push("passed");
  }
  if (Object.keys(clients).length === 3) {
    try { await verifyIdentitySqlClients(clients); evidence.checks.web_roles = ["passed"]; }
    catch { evidence.checks.web_roles = ["role_verification"]; }
  } else { evidence.checks.web_roles = ["unverified"]; }
  evidence.checks.same_database = Object.keys(lanes).every(k => !evidence.checks[k].includes("connection_role_or_query_unavailable"))
    && backends.size === 1 ? ["passed"] : ["unverified_or_different"];
  evidence.ok = Object.values(evidence.checks).every(c => c.length === 1 && c[0] === "passed");
  return evidence;
}

const evidence = await preflight(process.argv.slice(2));
process.stdout.write(JSON.stringify(evidence) + "\n");
process.exitCode = evidence.ok ? 0 : 1;
