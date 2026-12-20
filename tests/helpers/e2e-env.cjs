"use strict";
// Where the browser tests point: the CI stack (default) or the HA demo.
//   E2E_WEB_ORIGIN  web origin; default https://web-synthetic.test:<MEDICURIA_SYNTHETIC_WEB_PORT|13443> (CI).
//   E2E_PG_EXEC     how SQL evidence reaches PostgreSQL:
//                   unset  -> docker compose -f deploy/synthetic/compose.yaml -f compose.e2e.yaml exec -T postgres (CI)
//                   "demo" -> the Patroni leader of the HA demo: tries E2E_PG_CONTAINERS
//                             (default medicuria-synthetic-pg-a-1,medicuria-synthetic-pg-b-1) and keeps the one
//                             where select pg_is_in_recovery() is false (under compose.ha.yaml "postgres" is haproxy).
//                   other  -> a command prefix, JSON array or space-separated, e.g. "docker exec -i my-pg".
//   E2E_PG_PASSWORD_FILE  admin password file inside the container; default /run/medicuria/postgres_password.
// Evidence reads only; the app itself uses restricted roles.
const { execFileSync } = require("node:child_process");
const { randomUUID } = require("node:crypto");

const WEB_PORT = process.env.MEDICURIA_SYNTHETIC_WEB_PORT || "13443";
const WEB_ORIGIN = (process.env.E2E_WEB_ORIGIN || `https://web-synthetic.test:${WEB_PORT}`).replace(/\/+$/, "");
const PW_FILE = process.env.E2E_PG_PASSWORD_FILE || "/run/medicuria/postgres_password";
const CI_PREFIX = ["docker", "compose", "-f", "deploy/synthetic/compose.yaml", "-f", "deploy/synthetic/compose.e2e.yaml", "exec", "-T", "postgres"];

const psqlCmd = (db, query) =>
  `PGPASSWORD=$(cat ${PW_FILE}) psql -U postgres -d ${db} -At -v ON_ERROR_STOP=1 -c "${query}"`;
const run = (prefix, args) => execFileSync(prefix[0], [...prefix.slice(1), ...args], { encoding: "utf8" }).trim();

let cached;
function pgPrefix() {
  if (cached) return cached;
  const mode = (process.env.E2E_PG_EXEC || "").trim();
  if (!mode) return (cached = CI_PREFIX);
  if (mode === "demo") {
    const names = (process.env.E2E_PG_CONTAINERS || "medicuria-synthetic-pg-a-1,medicuria-synthetic-pg-b-1").split(",").map(s => s.trim()).filter(Boolean);
    for (const name of names) {
      const prefix = ["docker", "exec", "-i", name];
      try {
        if (run(prefix, ["sh", "-c", psqlCmd("postgres", "select pg_is_in_recovery()")]) === "f") return (cached = prefix);
      } catch { /* container down or replica unreachable: try the next */ }
    }
    throw new Error(`E2E_PG_EXEC=demo: no Patroni leader among ${names.join(", ")}`);
  }
  return (cached = mode.startsWith("[") ? JSON.parse(mode) : mode.split(/\s+/));
}

/** Runs one query as the admin role and returns the trimmed -At output. */
const sql = (db, query) => run(pgPrefix(), ["sh", "-c", psqlCmd(db, query)]);
/** A fresh UUID (no container needed). */
const newUuid = () => randomUUID();

module.exports = { WEB_ORIGIN, WEB_PORT, sql, newUuid, pgPrefix };
